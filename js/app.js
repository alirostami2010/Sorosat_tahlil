// ============================================
//  📊 سیستم تحلیل مشتریان - نسخه ۳
//  ذخیره با IndexedDB (قابلاطمینان، بزرگ)
// ============================================

const $ = id => document.getElementById(id);

// ===== متغیرها =====
let db = null;                  // اشاره‌گر به دیتابیس
let uploadedData = [];
let headers = [];
let filteredData = [];
let charts = {};
let currentFileName = '';
let isDirty = false;            // آیا تغییرات ذخیره نشده داریم؟

// ============================================
//  💾 مدیریت IndexedDB
// ============================================

function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('CustomerAnalysisDB', 2);

        // ساخت جدول‌ها (ObjectStore)
        request.onupgradeneeded = (e) => {
            const database = e.target.result;

            // جدول داده‌های فعلی (فقط یک ردیف)
            if (!database.objectStoreNames.contains('currentData')) {
                const os1 = database.createObjectStore('currentData');
                os1.createIndex('timestamp', 'timestamp', { unique: false });
            }

            // جدول دیتاست‌های ذخیره شده (چند ردیف)
            if (!database.objectStoreNames.contains('datasets')) {
                const os2 = database.createObjectStore('datasets', { keyPath: 'id', autoIncrement: true });
                os2.createIndex('fileName', 'fileName', { unique: false });
                os2.createIndex('timestamp', 'timestamp', { unique: false });
            }
        };

        request.onsuccess = (e) => {
            db = e.target.result;
            console.log('✅ IndexedDB باز شد');
            resolve(db);
        };

        request.onerror = (e) => {
            console.error('❌ خطا در باز کردن IndexedDB:', e);
            reject(e);
        };
    });
}

/** ذخیره در IndexedDB */
function saveToDB(storeName, data) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);

        // برای currentData: اول حذف بعد اضافه
        if (storeName === 'currentData') {
            const clearReq = store.clear();
            clearReq.onsuccess = () => {
                store.add(data);
            };
        } else {
            store.add(data);
        }

        tx.oncomplete = () => {
            setSaveStatus('saved', '✅ ذخیره شد');
            resolve();
        };
        tx.onerror = (e) => {
            setSaveStatus('error', '❌ خطا');
            reject(e);
        };
    });
}

/** خواندن از IndexedDB */
function loadFromDB(storeName) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);

        let request;
        if (storeName === 'currentData') {
            request = store.getAll();
        } else {
            request = store.getAll();
        }

        request.onsuccess = () => {
            resolve(request.result);
        };
        request.onerror = (e) => reject(e);
    });
}

/** حذف از IndexedDB */
function deleteFromDB(storeName, key) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);

        const req = key ? store.delete(key) : store.clear();

        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e);
    });
}

// ============================================
//  🟢 نوار وضعیت ذخیره
// ============================================

function setSaveStatus(state, text) {
    const dot = $('saveDot');
    const txt = $('saveText');
    dot.className = `dot ${state}`;
    txt.textContent = text;
}

// ============================================
//  🔄 بازیابی خودکار هنگام بارگذاری صفحه
// ============================================

window.addEventListener('DOMContentLoaded', async () => {
    setSaveStatus('idle', '🔄 در حال بازیابی...');

    try {
        await openDB();

        // ۱) بارگذاری داده فعلی
        const currentData = await loadFromDB('currentData');

        if (currentData && currentData.length > 0 && currentData[0].rows) {
            const saved = currentData[0];
            uploadedData = saved.rows;
            headers = saved.headers;
            currentFileName = saved.fileName || 'ذخیره شده';

            showFileInfo();
            populateSelects();
            settingsSection.style.display = 'block';

            setSaveStatus('saved', `✅ ${formatNumber(uploadedData.length)} رکورد بازیابی شد`);
            showToast(`✅ ${formatNumber(uploadedData.length)} رکورد بازیابی شد`, 'info');
        } else {
            setSaveStatus('idle', 'آماده');
        }

        // ۲) بارگذاری تنظیمات
        const allData = await loadFromDB('currentData');
        if (allData && allData[0] && allData[0].settings) {
            const s = allData[0].settings;
            setTimeout(() => {
                if (s.category) $('categoryColumn').value = s.category;
                if (s.value) $('valueColumn').value = s.value;
                if (s.date) $('dateColumn').value = s.date;
                if (s.text) $('textColumn').value = s.text;
            }, 200);
        }

        // ۳) نمایش دیتاست‌ها
        renderSavedDatasets();

    } catch (err) {
        console.error(err);
        setSaveStatus('error', '❌ خطا در بازیابی');
        showToast('❌ خطا در بازیابی داده‌ها', 'error');
    }
});

// ============================================
//  📥 آپلود فایل
// ============================================

const dropZone = $('dropZone');
const fileInput = $('fileInput');
const jsonFileInput = $('jsonFileInput');

dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', e => {
    e.preventDefault();
    dropZone.style.background = 'rgba(255,255,255,0.3)';
});

dropZone.addEventListener('dragleave', () => {
    dropZone.style.background = '';
});

dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.style.background = '';
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
});

fileInput.addEventListener('change', e => {
    if (e.target.files[0]) processFile(e.target.files[0]);
});

async function processFile(file) {
    const name = file.name.toLowerCase();
    currentFileName = file.name;

    setSaveStatus('saving', '🔄 در حال خواندن فایل...');

    try {
        if (name.endsWith('.json')) {
            await readJSONFile(file);
        } else {
            await readExcelFile(file);
        }

        // ذخیره خودکار
        await saveCurrentData();

        showFileInfo();
        populateSelects();
        settingsSection.style.display = 'block';

        showToast(`✅ ${formatNumber(uploadedData.length)} رکورد بارگذاری شد`, 'success');

    } catch (err) {
        console.error(err);
        setSaveStatus('error', '❌ خطا');
        showToast('❌ خطا: ' + err.message, 'error');
    }
}

/** خواندن فایل اکسل + CSV */
function readExcelFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        const name = file.name.toLowerCase();

        reader.onload = e => {
            try {
                let rows = [];

                if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm')) {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array', cellDates: true });

                    // اولین شیت غیرخالی
                    for (let sn of workbook.SheetNames) {
                        const sheet = workbook.Sheets[sn];
                        rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
                        if (rows.length > 0) break;
                    }
                } else {
                    // CSV, TSV, TXT
                    const text = new TextDecoder('utf-8').decode(e.target.result);
                    const firstLine = text.split('\n')[0];
                    let delimiter = ',';
                    if (firstLine.split('\t').length > firstLine.split(',').length) delimiter = '\t';
                    if (firstLine.split(';').length > firstLine.split(',').length) delimiter = ';';
                    rows = parseCSV(text, delimiter);
                }

                if (rows.length === 0) {
                    reject(new Error('فایل خالی است'));
                    return;
                }

                // پاکسازی هدرها
                uploadedData = rows;
                headers = Object.keys(rows[0]);
                resolve(rows);

            } catch (err) {
                reject(err);
            }
        };

        reader.onerror = () => reject(new Error('خطا در خواندن فایل'));
        reader.readAsArrayBuffer(file);
    });
}

/** خواندن JSON */
function readJSONFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => {
            try {
                const json = JSON.parse(e.target.result);

                if (Array.isArray(json)) {
                    uploadedData = json;
                } else if (json.data && Array.isArray(json.data)) {
                    uploadedData = json.data;
                } else if (json.rows && Array.isArray(json.rows)) {
                    uploadedData = json.rows;
                } else {
                    const firstArray = Object.values(json).find(v => Array.isArray(v));
                    if (firstArray) uploadedData = firstArray;
                    else throw new Error('ساختار JSON نامفهوم');
                }

                headers = Object.keys(uploadedData[0]);
                resolve(uploadedData);
            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = () => reject(new Error('خطا در خواندن JSON'));
        reader.readAsText(file, 'utf-8');
    });
}

/** پارس CSV */
function parseCSV(text, delimiter) {
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return [];

    const headers = parseCSVLine(lines[0], delimiter);
    return lines.slice(1).map(line => {
        const values = parseCSVLine(line, delimiter);
        const row = {};
        headers.forEach((h, i) => {
            row[h.trim()] = (values[i] || '').trim();
        });
        return row;
    });
}

function parseCSVLine(line, delimiter) {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') inQuotes = !inQuotes;
        else if (char === delimiter && !inQuotes) {
            result.push(current);
            current = '';
        } else current += char;
    }
    result.push(current);
    return result;
}

// ============================================
//  💾 ذخیره در IndexedDB
// ============================================

/** ذخیره داده فعلی */
async function saveCurrentData() {
    if (uploadedData.length === 0) return;

    setSaveStatus('saving', '💾 در حال ذخیره...');

    const settings = {
        category: $('categoryColumn').value,
        value: $('valueColumn').value,
        date: $('dateColumn').value,
        text: $('textColumn').value
    };

    try {
        await saveToDB('currentData', {
            fileName: currentFileName,
            headers: headers,
            rows: uploadedData,
            settings: settings,
            timestamp: Date.now()
        });
        isDirty = false;
    } catch (err) {
        console.error('خطا در ذخیره:', err);
        setSaveStatus('error', '❌ خطا در ذخیره');
    }
}

/** دکمه ذخیره دائمی */
$('btnSaveToDB').addEventListener('click', async () => {
    if (uploadedData.length === 0) {
        showToast('⚠️ داده‌ای برای ذخیره نیست', 'error');
        return;
    }

    await saveCurrentData();

    // همچنین به لیست دیتاست‌ها هم اضافه کن
    try {
        await saveToDB('datasets', {
            fileName: currentFileName,
            headers: headers,
            data: uploadedData,
            timestamp: Date.now(),
            rowCount: uploadedData.length
        });
        renderSavedDatasets();
        showToast('✅ ذخیره دائمی انجام شد', 'success');
    } catch (err) {
        showToast('❌ خطا در ذخیره: ' + err.message, 'error');
    }
});

/** دکمه دانلود JSON */
$('btnDownloadJSON').addEventListener('click', () => {
    if (uploadedData.length === 0) return showToast('⚠️ داده‌ای نیست', 'error');

    const json = JSON.stringify({
        fileName: currentFileName,
        exportDate: new Date().toISOString(),
        count: uploadedData.length,
        data: uploadedData
    }, null, 2);

    downloadFile(json, 'application/json;charset=utf-8', `data-${Date.now()}.json`);
    showToast('✅ فایل JSON دانلود شد', 'success');
});

/** دکمه بارگذاری JSON */
$('btnUploadJSON').addEventListener('click', () => jsonFileInput.click());

jsonFileInput.addEventListener('change', e => {
    if (e.target.files[0]) processFile(e.target.files[0]);
});

// ============================================
//  📁 دیتاست‌های ذخیره شده
// ============================================

async function renderSavedDatasets() {
    try {
        const datasets = await loadFromDB('datasets');
        const section = $('savedSection');
        const list = $('savedList');

        if (!datasets || datasets.length === 0) {
            section.style.display = 'none';
            return;
        }

        section.style.display = 'block';

        // مرتب‌سازی: جدیدترین اول
        datasets.sort((a, b) => b.timestamp - a.timestamp);

        list.innerHTML = datasets.map(ds => `
            <div class="saved-item" onclick="loadDataset(${ds.id})">
                <div>
                    <div class="saved-name">📄 ${ds.fileName || 'بدون نام'}</div>
                    <div class="saved-meta">
                        ${formatNumber(ds.rowCount)} ردیف •
                        ${new Date(ds.timestamp).toLocaleDateString('fa-IR')}
                    </div>
                </div>
                <button class="btn-delete-ds"
                    onclick="event.stopPropagation(); deleteDataset(${ds.id})">✕</button>
            </div>
        `).join('');

    } catch (err) {
        console.error('خطا در رندر دیتاست‌ها:', err);
    }
}

/** بارگذاری دیتاست */
async function loadDataset(id) {
    try {
        const tx = db.transaction('datasets', 'readonly');
        const store = tx.objectStore('datasets');
        const req = store.get(id);

        req.onsuccess = async () => {
            const ds = req.result;
            if (!ds) return showToast('❌ دیتاست پیدا نشد', 'error');

            uploadedData = ds.data;
            headers = Object.keys(ds.data[0] || {});
            currentFileName = ds.fileName || 'ذخیره شده';

            await saveCurrentData();
            showFileInfo();
            populateSelects();
            settingsSection.style.display = 'block';
            dashboard.style.display = 'none';

            showToast(`✅ "${ds.fileName}" بارگذاری شد`, 'success');
        };

    } catch (err) {
        showToast('❌ خطا: ' + err.message, 'error');
    }
}

/** حذف دیتاست */
async function deleteDataset(id) {
    if (!confirm('این دیتاست حذف شود؟')) return;

    try {
        await deleteFromDB('datasets', id);
        renderSavedDatasets();
        showToast('🗑️ حذف شد', 'info');
    } catch (err) {
        showToast('❌ خطا: ' + err.message, 'error');
    }
}

// ساخت توابع سراسری برای استفاده در HTML
window.loadDataset = loadDataset;
window.deleteDataset = deleteDataset;

// ============================================
//  📋 نمایش اطلاعات فایل
// ============================================

function showFileInfo() {
    $('fileName').textContent = currentFileName;
    $('rowCount').textContent = formatNumber(uploadedData.length);
    $('colCount').textContent = formatNumber(headers.length);
    $('fileInfo').style.display = 'flex';
    $('dropZone').style.display = 'none';
}

// ============================================
//  ⚙️ تنظیمات
// ============================================

function populateSelects() {
    const empty = '<option value="">— انتخاب —</option>';
    const detected = detectColumnTypes();

    ['categoryColumn', 'valueColumn', 'dateColumn', 'textColumn'].forEach((id, idx) => {
        const keys = ['category', 'value', 'date', 'text'];
        $(id).innerHTML = empty + headers.map(h =>
            `<option value="${h}" ${h === detected[keys[idx]] ? 'selected' : ''}>${h}</option>`
        ).join('');
    });
}

function detectColumnTypes() {
    const result = { category: '', value: '', date: '', text: '' };
    const sample = uploadedData.slice(0, 50);

    headers.forEach(h => {
        const vals = sample.map(r => r[h]);
        const numCount = vals.filter(v => v !== '' && v !== null && v !== undefined &&
            !isNaN(parseFloat(String(v).replace(/,/g, '')))).length;
        const dateCount = vals.filter(v => isDateFormat(v)).length;
        const numRatio = numCount / vals.length;
        const dateRatio = dateCount / vals.length;

        if (dateRatio > 0.5 && !result.date) {
            result.date = h;
        } else if (numRatio > 0.7 && !result.value) {
            result.value = h;
        } else if (numRatio < 0.3 && !result.category) {
            const unique = new Set(vals).size;
            if (unique < vals.length * 0.7) {
                result.category = h;
            } else if (!result.text) {
                result.text = h;
            }
        }
    });

    return result;
}

function isDateFormat(v) {
    if (!v) return false;
    const s = String(v).trim();
    return /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(s) ||
           /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(s) ||
           !isNaN(Date.parse(s));
}

// ============================================
//  🔍 تحلیل
// ============================================

$('analyzeBtn').addEventListener('click', () => {
    const val = $('valueColumn').value;
    if (!val) return showToast('⚠️ ستون مقدار عددی را انتخاب کنید', 'error');

    const cat = $('categoryColumn').value;
    const date = $('dateColumn').value;

    filteredData = uploadedData.map(row => ({
        category: cat ? String(row[cat] || 'نامشخص') : '',
        value: parseFloat(String(row[val]).replace(/,/g, '')) || 0,
        date: date ? parseDate(row[date]) : null
    }));

    $('dashboard').style.display = 'block';
    $('dashboard').scrollIntoView({ behavior: 'smooth' });

    updateStats();
    renderCharts(cat, date);
    buildTable();
});

function parseDate(v) {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
}

// ============================================
//  📊 آمار
// ============================================

function updateStats() {
    const values = filteredData.map(d => d.value);
    const total = values.length;
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = total > 0 ? sum / total : 0;
    const min = total ? Math.min(...values) : 0;
    const max = total ? Math.max(...values) : 0;

    animateNumber('statTotal', total);
    animateNumber('statSum', sum);
    animateNumber('statAvg', Math.round(avg));
    animateNumber('statMin', min);
    animateNumber('statMax', max);
}

function animateNumber(id, target) {
    const el = $(id);
    const dur = 700, t0 = performance.now();
    function step(now) {
        const p = Math.min((now - t0) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = formatNumber(Math.round(target * ease));
        if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
}

// ============================================
//  📈 نمودارها
// ============================================

function renderCharts(cat, dateCol) {
    const colors = ['#4a90d9','#27ae60','#f39c12','#e74c3c','#8e44ad',
        '#1abc9c','#e67e22','#34495e','#d35400','#c0392b',
        '#2980b9','#2ecc71','#9b59b6','#16a085','#f1c40f'];

    if (cat) {
        const map = {};
        filteredData.forEach(d => {
            map[d.category] = (map[d.category] || 0) + d.value;
        });

        const labels = Object.keys(map);
        const values = Object.values(map);
        const cols = labels.map((_, i) => colors[i % colors.length]);

        if (charts.pie) charts.pie.destroy();
        charts.pie = new Chart($('pieChart'), {
            type: 'pie',
            data: {
                labels,
                datasets: [{ data: values, backgroundColor: cols, borderWidth: 2, borderColor: '#fff' }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { position: 'bottom' },
                    tooltip: {
                        callbacks: {
                            label: ctx => {
                                const t = values.reduce((a, b) => a + b, 0);
                                return `${ctx.label}: ${formatNumber(ctx.raw)} (${((ctx.raw/t)*100).toFixed(1)}%)`;
                            }
                        }
                    }
                }
            }
        });

        if (charts.bar) charts.bar.destroy();
        charts.bar = new Chart($('barChart'), {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    data: values,
                    backgroundColor: cols.map(c => c + 'cc'),
                    borderColor: cols, borderWidth: 2, borderRadius: 8
                }]
            },
            options: {
                responsive: true,
                plugins: { legend: { display: false } },
                scales: {
                    y: { beginAtZero: true, grid: { color: '#f0f0f0' } },
                    x: { grid: { display: false } }
                }
            }
        });
    }

    if (dateCol) {
        const dateMap = {};
        filteredData.filter(d => d.date).forEach(d => {
            const key = `${d.date.getFullYear()}-${String(d.date.getMonth()+1).padStart(2,'0')}`;
            dateMap[key] = (dateMap[key] || 0) + d.value;
        });

        const dLabels = Object.keys(dateMap).sort();
        const dValues = dLabels.map(k => dateMap[k]);

        if (dLabels.length > 0) {
            if (charts.line) charts.line.destroy();
            charts.line = new Chart($('lineChart'), {
                type: 'line',
                data: {
                    labels: dLabels,
                    datasets: [{
                        data: dValues,
                        borderColor: '#667eea',
                        backgroundColor: 'rgba(102,126,234,0.1)',
                        borderWidth: 3, fill: true, tension: 0.4,
                        pointRadius: 4, pointHoverRadius: 7
                    }]
                },
                options: {
                    responsive: true,
                    plugins: { legend: { display: false } },
                    scales: {
                        y: { beginAtZero: true, grid: { color: '#f0f0f0' } },
                        x: { grid: { display: false } }
                    }
                }
            });
        }
    }
}

// ============================================
//  📋 جدول
// ============================================

function buildTable() {
    $('tableHead').innerHTML = `<tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>`;
    renderTableRows(uploadedData);
}

function renderTableRows(data) {
    const pageSize = $('pageSize').value;
    const limit = pageSize === 'all' ? data.length : parseInt(pageSize);
    const rows = data.slice(0, limit);

    let html = rows.map(row =>
        `<tr>${headers.map(h => {
            let val = row[h];
            if (val !== '' && val !== null && val !== undefined &&
                !isNaN(parseFloat(val))) {
                val = formatNumber(parseFloat(val));
            }
            return `<td>${val ?? ''}</td>`;
        }).join('')}</tr>`
    ).join('');

    if (data.length > limit) {
        html += `<tr><td colspan="${headers.length}" style="text-align:center;padding:20px;color:#999">
            ⚠️ ${formatNumber(data.length - limit)} ردیف دیگر
        </td></tr>`;
    }

    $('tableBody').innerHTML = html;
}

$('searchInput').addEventListener('input', e => {
    const q = e.target.value.toLowerCase().trim();
    if (!q) return renderTableRows(uploadedData);
    renderTableRows(uploadedData.filter(row =>
        headers.some(h => String(row[h] || '').toLowerCase().includes(q))
    ));
});

$('pageSize').addEventListener('change', () => {
    $('searchInput').dispatchEvent(new Event('input'));
});

// ============================================
//  📤 خروجی
// ============================================

$('exportCSV').addEventListener('click', () => {
    if (!uploadedData.length) return showToast('⚠️ داده‌ای نیست', 'error');
    let csv = '\uFEFF' + headers.join(',') + '\n';
    uploadedData.forEach(row => {
        csv += headers.map(h => {
            let v = String(row[h] ?? '');
            if (v.includes(',') || v.includes('\n') || v.includes('"'))
                v = '"' + v.replace(/"/g, '""') + '"';
            return v;
        }).join(',') + '\n';
    });
    downloadFile(csv, 'text/csv;charset=utf-8', `report-${Date.now()}.csv`);
    showToast('✅ CSV دانلود شد', 'success');
});

$('exportJSON').addEventListener('click', () => {
    if (!uploadedData.length) return showToast('⚠️ داده‌ای نیست', 'error');
    const json = JSON.stringify({
        fileName: currentFileName,
        count: uploadedData.length,
        data: uploadedData
    }, null, 2);
    downloadFile(json, 'application/json;charset=utf-8', `report-${Date.now()}.json`);
    showToast('✅ JSON دانلود شد', 'success');
});

function downloadFile(content, type, filename) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}

// ============================================
//  🗑️ حذف
// ============================================

$('clearFile').addEventListener('click', () => {
    $('deleteModal').style.display = 'flex';
});

$('deleteAll').addEventListener('click', () => {
    $('deleteModal').style.display = 'flex';
});

$('cancelDelete').addEventListener('click', () => {
    $('deleteModal').style.display = 'none';
});

$('confirmDelete').addEventListener('click', async () => {
    const delData = $('delData').checked;
    const delSettings = $('delSettings').checked;
    const delAll = $('delAllDatasets').checked;

    try {
        if (delData) {
            await deleteFromDB('currentData');
            uploadedData = [];
            headers = [];
            filteredData = [];
            currentFileName = '';

            $('fileInfo').style.display = 'none';
            $('settingsSection').style.display = 'none';
            $('dashboard').style.display = 'none';
            $('dropZone').style.display = 'block';
            fileInput.value = '';
            $('searchInput').value = '';

            Object.values(charts).forEach(c => c && c.destroy());
            charts = {};
        }

        if (delAll) {
            await deleteFromDB('datasets');
            renderSavedDatasets();
        }

        if (delData) setSaveStatus('idle', 'آماده');
        $('deleteModal').style.display = 'none';
        showToast('🗑️ حذف انجام شد', 'info');

    } catch (err) {
        showToast('❌ خطا: ' + err.message, 'error');
    }
});

// ============================================
//  🛠️ ابزارها
// ============================================

function formatNumber(num) {
    return Number(num).toLocaleString('fa-IR');
}

function showToast(msg, type = 'success') {
    const t = $('toast');
    t.textContent = msg;
    t.className = `toast show ${type}`;
    setTimeout(() => t.className = 'toast', 3000);
}

// جلوگیری از پَر شدن با رفرش ناخواسته
window.addEventListener('beforeunload', async (e) => {
    if (uploadedData.length > 0 && isDirty) {
        await saveCurrentData();
    }
});

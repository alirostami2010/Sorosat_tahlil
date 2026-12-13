// ============================================
//  📊 سیستم تحلیل اطلاعات مشتریان - نسخه ۲
//  با ذخیره JSON و پایداری داده‌ها
// ============================================

// ===== کلیدهای localStorage =====
const STORAGE_KEYS = {
    CURRENT_DATA: 'ca_current_data',
    CURRENT_SETTINGS: 'ca_current_settings',
    ALL_DATASETS: 'ca_all_datasets'
};

// ===== متغیرهای سراسری =====
let uploadedData = [];
let headers = [];
let filteredData = [];
let charts = {};
let currentFileName = '';

// ===== انتخاب عناصر =====
const $ = id => document.getElementById(id);

const dropZone = $('dropZone');
const fileInput = $('fileInput');
const jsonFileInput = $('jsonFileInput');
const fileInfo = $('fileInfo');
const settingsSection = $('settingsSection');
const dashboard = $('dashboard');
const deleteModal = $('deleteModal');
const toast = $('toast');

// ============================================
//  🔧 ابزارهای کمکی
// ============================================

/** نمایش پیام */
function showToast(msg, type = 'success') {
    toast.textContent = msg;
    toast.className = `toast show ${type}`;
    setTimeout(() => toast.className = 'toast', 3000);
}

/** ذخیره در localStorage با مدیریت خطا */
function saveToStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (e) {
        // حافظه پر است؟
        if (e.name === 'QuotaExceededError') {
            showToast('⚠️ حافظه مرورگر پر است! بعضی داده‌ها حذف شوند', 'error');
            // تلاش برای آزاد کردن فضا
            freeUpSpace();
            // دوباره تلاش
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch (e2) {
                showToast('❌ خطا در ذخیره سازی', 'error');
                return false;
            }
        }
        showToast('❌ خطا در ذخیره‌سازی: ' + e.message, 'error');
        return false;
    }
}

/** خواندن از localStorage */
function loadFromStorage(key, defaultVal = null) {
    try {
        const val = localStorage.getItem(key);
        return val ? JSON.parse(val) : defaultVal;
    } catch {
        return defaultVal;
    }
}

/** آزاد کردن فضا */
function freeUpSpace() {
    // حذف دیتاست‌های قدیمی‌تر از ۳۰ روز
    const datasets = loadFromStorage(STORAGE_KEYS.ALL_DATASETS, []);
    const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
    const cleaned = datasets.filter(d => d.timestamp > thirtyDaysAgo);
    saveToStorage(STORAGE_KEYS.ALL_DATASETS, cleaned);
}

/** فرمت اعداد فارسی */
function formatNumber(num) {
    return Number(num).toLocaleString('fa-IR');
}

/** دریافت حجم localStorage */
function getStorageSize() {
    let total = 0;
    for (let key in localStorage) {
        if (localStorage.hasOwnProperty(key)) {
            total += localStorage[key].length + key.length;
        }
    }
    return (total / 1024).toFixed(1); // KB
}

// ============================================
//  🔄 بازیابی داده‌ها هنگام بارگذاری صفحه
// ============================================
window.addEventListener('DOMContentLoaded', () => {
    // ۱) بارگذاری داده فعلی
    const savedData = loadFromStorage(STORAGE_KEYS.CURRENT_DATA, null);
    if (savedData && savedData.rows && savedData.rows.length > 0) {
        uploadedData = savedData.rows;
        headers = savedData.headers;
        currentFileName = savedData.fileName || 'ذخیره شده';

        showFileInfo();
        populateSelects();
        settingsSection.style.display = 'block';

        showToast(`✅ ${formatNumber(uploadedData.length)} رکورد بازیابی شد`, 'info');
    }

    // ۲) بارگذاری تنظیمات
    const savedSettings = loadFromStorage(STORAGE_KEYS.CURRENT_SETTINGS, null);
    if (savedSettings && uploadedData.length > 0) {
        setTimeout(() => {
            $('categoryColumn').value = savedSettings.category || '';
            $('valueColumn').value = savedSettings.value || '';
            $('dateColumn').value = savedSettings.date || '';
            $('textColumn').value = savedSettings.text || '';
        }, 100);
    }

    // ۳) نمایش دیتاست‌های ذخیره شده
    renderSavedDatasets();

    // ۴) نمایش نوار حافظه
    updateStorageBadge();
});

// ============================================
//  📥 آپلود فایل (اکسل + CSV + هر فرمت)
// ============================================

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

/**
 * پردازش هر فرمت فایل
 * پشتیبانی: xlsx, xls, csv, tsv, txt, json
 */
function processFile(file) {
    const name = file.name.toLowerCase();
    currentFileName = file.name;

    // تشخیص نوع فایل
    if (name.endsWith('.json')) {
        readJSONFile(file);
        return;
    }

    // بقیه فرمت‌ها (اکسل + CSV)
    const reader = new FileReader();

    reader.onload = e => {
        try {
            let rows = [];
            let cols = [];

            // فرمت‌های اکسل
            if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm')) {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });

                // همه شیت‌ها رو بررسی کن
                const firstSheet = workbook.SheetNames[0];
                const sheet = workbook.Sheets[firstSheet];

                rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });

                // اگر شیت خالی بود، بقیه رو امتحان کن
                if (rows.length === 0) {
                    for (let sn of workbook.SheetNames) {
                        const s = workbook.Sheets[sn];
                        rows = XLSX.utils.sheet_to_json(s, { defval: '', raw: false });
                        if (rows.length > 0) {
                            currentFileName = `${file.name} (شیت: ${sn})`;
                            break;
                        }
                    }
                }

            // CSV + TSV + TXT
            } else {
                const text = new TextDecoder('utf-8').decode(e.target.result);

                // تشخیص جداکننده
                const firstLine = text.split('\n')[0];
                let delimiter = ',';
                if (firstLine.split('\t').length > firstLine.split(',').length) delimiter = '\t';
                if (firstLine.split(';').length > firstLine.split(',').length) delimiter = ';';

                rows = parseCSV(text, delimiter);
            }

            if (rows.length === 0) {
                showToast('❌ فایل خالی است!', 'error');
                return;
            }

            // استخراج هدرها
            headers = Object.keys(rows[0]);
            uploadedData = rows;

            // نمایش
            showFileInfo();
            populateSelects();
            settingsSection.style.display = 'block';

            // ذخیره خودکار
            autoSave();

            showToast(`✅ ${formatNumber(rows.length)} رکورد بارگذاری شد`, 'success');

        } catch (error) {
            console.error(error);
            showToast('❌ خطا در خواندن فایل: ' + error.message, 'error');
        }
    };

    // خواندن
    if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm')) {
        reader.readAsArrayBuffer(file);
    } else {
        reader.readAsArrayBuffer(file);
    }
}

/** پارس CSV دستی (برای فرمت‌های عجیب) */
function parseCSV(text, delimiter) {
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return [];

    // پارس سطر اول (هدر)
    const headers = parseCSVLine(lines[0], delimiter);

    // پارس بقیه سطرها
    return lines.slice(1).map(line => {
        const values = parseCSVLine(line, delimiter);
        const row = {};
        headers.forEach((h, i) => {
            row[h.trim()] = (values[i] || '').trim();
        });
        return row;
    });
}

/** پارس یک خط CSV با رعایت نقل قول */
function parseCSVLine(line, delimiter) {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === delimiter && !inQuotes) {
            result.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    result.push(current);
    return result;
}

/** خواندن فایل JSON */
function readJSONFile(file) {
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const json = JSON.parse(e.target.result);

            // ساختارهای مختلف JSON رو پشتیبانی کن
            if (Array.isArray(json)) {
                uploadedData = json;
            } else if (json.rows && Array.isArray(json.rows)) {
                uploadedData = json.rows;
            } else if (json.data && Array.isArray(json.data)) {
                uploadedData = json.data;
            } else if (json.customers && Array.isArray(json.customers)) {
                uploadedData = json.customers;
            } else {
                // تلاش: اولین آرایه‌ای که پیدا کنی
                const firstArray = Object.values(json).find(v => Array.isArray(v));
                if (firstArray) {
                    uploadedData = firstArray;
                } else {
                    throw new Error('ساختار JSON نامفهوم است');
                }
            }

            if (uploadedData.length === 0) {
                showToast('❌ فایل JSON خالی است!', 'error');
                return;
            }

            headers = Object.keys(uploadedData[0]);
            showFileInfo();
            populateSelects();
            settingsSection.style.display = 'block';
            autoSave();

            showToast(`✅ ${formatNumber(uploadedData.length)} رکورد JSON بارگذاری شد`, 'success');

        } catch (err) {
            showToast('❌ خطا در خواندن JSON: ' + err.message, 'error');
        }
    };
    reader.readAsText(file, 'utf-8');
}

// ============================================
//  💾 ذخیره و بارگذاری JSON
// ============================================

/** ذخیره خودکار در localStorage */
function autoSave() {
    const success = saveToStorage(STORAGE_KEYS.CURRENT_DATA, {
        fileName: currentFileName,
        headers: headers,
        rows: uploadedData,
        timestamp: Date.now()
    });

    if (success) {
        updateStorageBadge();
    }
}

/** دکمه ذخیره JSON (دانلود فایل) */
$('saveAsJSON').addEventListener('click', () => {
    if (uploadedData.length === 0) {
        showToast('⚠️ ابتدا فایل بارگذاری کنید', 'error');
        return;
    }

    const json = {
        fileName: currentFileName,
        exportDate: new Date().toISOString(),
        recordCount: uploadedData.length,
        headers: headers,
        data: uploadedData
    };

    const blob = new Blob([JSON.stringify(json, null, 2)], {
        type: 'application/json;charset=utf-8'
    });

    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `data-${new Date().toISOString().slice(0,10)}.json`;
    a.click();

    showToast('✅ فایل JSON دانلود شد', 'success');
});

/** دکمه بارگذاری JSON */
$('loadJSON').addEventListener('click', () => jsonFileInput.click());

jsonFileInput.addEventListener('change', e => {
    if (e.target.files[0]) readJSONFile(e.target.files[0]);
});

// ============================================
//  📁 دیتاست‌های ذخیره شده
// ============================================

/** رندر لیست دیتاست‌ها */
function renderSavedDatasets() {
    const datasets = loadFromStorage(STORAGE_KEYS.ALL_DATASETS, []);
    const section = $('savedSection');
    const list = $('savedList');

    if (datasets.length === 0) {
        section.style.display = 'none';
        return;
    }

    section.style.display = 'block';

    list.innerHTML = datasets.map((ds, index) => `
        <div class="saved-item" onclick="loadDataset(${index})">
            <div>
                <div class="saved-name">📄 ${ds.fileName}</div>
                <div class="saved-meta">
                    ${formatNumber(ds.rowCount)} ردیف •
                    ${new Date(ds.timestamp).toLocaleDateString('fa-IR')}
                </div>
            </div>
            <button class="btn-delete-ds" onclick="event.stopPropagation(); deleteDataset(${index})">✕</button>
        </div>
    `).join('');
}

/** بارگذاری یک دیتاست */
function loadDataset(index) {
    const datasets = loadFromStorage(STORAGE_KEYS.ALL_DATASETS, []);
    const ds = datasets[index];

    if (!ds) return;

    uploadedData = ds.data;
    headers = Object.keys(ds.data[0] || {});
    currentFileName = ds.fileName;

    autoSave();
    showFileInfo();
    populateSelects();
    settingsSection.style.display = 'block';
    dashboard.style.display = 'none';

    showToast(`✅ دیتاست "${ds.fileName}" بارگذاری شد`, 'success');
}

/** حذف یک دیتاست */
function deleteDataset(index) {
    if (!confirm('این دیتاست حذف شود؟')) return;

    let datasets = loadFromStorage(STORAGE_KEYS.ALL_DATASETS, []);
    const name = datasets[index]?.fileName || '';
    datasets.splice(index, 1);

    saveToStorage(STORAGE_KEYS.ALL_DATASETS, datasets);
    renderSavedDatasets();
    updateStorageBadge();

    showToast(`🗑️ دیتاست "${name}" حذف شد`, 'info');
}

// ============================================
//  📋 نمایش اطلاعات فایل
// ============================================

function showFileInfo() {
    $('fileName').textContent = currentFileName;
    $('rowCount').textContent = formatNumber(uploadedData.length);
    $('colCount').textContent = formatNumber(headers.length);
    fileInfo.style.display = 'flex';
    dropZone.style.display = 'none';
}

// ============================================
//  ⚙️ تنظیمات تحلیل
// ============================================

function populateSelects() {
    const empty = '<option value="">— انتخاب —</option>';
    const detected = detectColumnTypes();

    $('categoryColumn').innerHTML = empty + headers.map(h =>
        `<option value="${h}" ${h === detected.category ? 'selected' : ''}>${h}</option>`
    ).join('');

    $('valueColumn').innerHTML = empty + headers.map(h =>
        `<option value="${h}" ${h === detected.value ? 'selected' : ''}>${h}</option>`
    ).join('');

    $('dateColumn').innerHTML = empty + headers.map(h =>
        `<option value="${h}" ${h === detected.date ? 'selected' : ''}>${h}</option>`
    ).join('');

    $('textColumn').innerHTML = empty + headers.map(h =>
        `<option value="${h}" ${h === detected.text ? 'selected' : ''}>${h}</option>`
    ).join('');
}

function detectColumnTypes() {
    const result = { category: '', value: '', date: '', text: '' };
    const sample = uploadedData.slice(0, 50);

    headers.forEach(h => {
        const vals = sample.map(r => r[h]);
        const numCount = vals.filter(v => v !== '' && !isNaN(parseFloat(String(v).replace(/,/g, '')))).length;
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

/** ذخیره تنظیمات */
$('saveSettings').addEventListener('click', () => {
    saveToStorage(STORAGE_KEYS.CURRENT_SETTINGS, {
        category: $('categoryColumn').value,
        value: $('valueColumn').value,
        date: $('dateColumn').value,
        text: $('textColumn').value
    });
    showToast('✅ تنظیمات ذخیره شد', 'success');
});

// ============================================
//  🔍 شروع تحلیل
// ============================================

$('analyzeBtn').addEventListener('click', () => {
    const valueCol = $('valueColumn').value;
    if (!valueCol) {
        showToast('⚠️ حداقل ستون مقدار عددی را انتخاب کنید', 'error');
        return;
    }

    const cat = $('categoryColumn').value;
    const val = $('valueColumn').value;
    const date = $('dateColumn').value;
    const text = $('textColumn').value;

    filteredData = uploadedData.map(row => ({
        category: cat ? String(row[cat] || 'نامشخص') : '',
        value: parseFloat(String(row[val]).replace(/,/g, '')) || 0,
        date: date ? parseDate(row[date]) : null,
        text: text ? String(row[text] || '') : ''
    }));

    dashboard.style.display = 'block';
    dashboard.scrollIntoView({ behavior: 'smooth' });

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
    const start = 0;
    const dur = 700;
    const t0 = performance.now();

    function step(now) {
        const p = Math.min((now - t0) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = formatNumber(Math.round(start + (target - start) * ease));
        if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
}

// ============================================
//  📈 نمودارها
// ============================================

function renderCharts(cat, dateCol) {
    const colors = [
        '#4a90d9','#27ae60','#f39c12','#e74c3c','#8e44ad',
        '#1abc9c','#e67e22','#34495e','#d35400','#c0392b',
        '#2980b9','#2ecc71','#e74c3c','#9b59b6','#16a085'
    ];

    // نمودار دایره‌ای + میله‌ای
    if (cat) {
        const map = {};
        filteredData.forEach(d => {
            map[d.category] = (map[d.category] || 0) + d.value;
        });

        const labels = Object.keys(map);
        const values = Object.values(map);
        const cols = labels.map((_, i) => colors[i % colors.length]);

        // دایره‌ای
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
                                const total = values.reduce((a, b) => a + b, 0);
                                const pct = ((ctx.raw / total) * 100).toFixed(1);
                                return `${ctx.label}: ${formatNumber(ctx.raw)} (${pct}%)`;
                            }
                        }
                    }
                }
            }
        });

        // میله‌ای
        if (charts.bar) charts.bar.destroy();
        charts.bar = new Chart($('barChart'), {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    data: values,
                    backgroundColor: cols.map(c => c + 'cc'),
                    borderColor: cols,
                    borderWidth: 2,
                    borderRadius: 8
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

    // نمودار خطی
    if (dateCol) {
        const dateMap = {};
        filteredData.filter(d => d.date).forEach(d => {
            const key = `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, '0')}`;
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
                        borderWidth: 3,
                        fill: true,
                        tension: 0.4,
                        pointRadius: 4,
                        pointHoverRadius: 7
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

    let html = rows.map(row => {
        return `<tr>${headers.map(h => {
            let val = row[h];
            if (!isNaN(parseFloat(val)) && val !== '' && val !== null && val !== undefined) {
                val = formatNumber(parseFloat(val));
            }
            return `<td>${val ?? ''}</td>`;
        }).join('')}</tr>`;
    }).join('');

    if (data.length > limit) {
        html += `<tr><td colspan="${headers.length}" style="text-align:center;padding:20px;color:#999">
            ⚠️ ${formatNumber(data.length - limit)} ردیف دیگر (صفحه ${pageSize === 'all' ? 'همه' : pageSize})
        </td></tr>`;
    }

    $('tableBody').innerHTML = html;
}

// جستجو
$('searchInput').addEventListener('input', e => {
    const q = e.target.value.toLowerCase().trim();
    if (!q) return renderTableRows(uploadedData);
    const filtered = uploadedData.filter(row =>
        headers.some(h => String(row[h] || '').toLowerCase().includes(q))
    );
    renderTableRows(filtered);
});

// تعداد سطر
$('pageSize').addEventListener('change', () => {
    const q = $('searchInput').value.toLowerCase().trim();
    if (q) {
        const filtered = uploadedData.filter(row =>
            headers.some(h => String(row[h] || '').toLowerCase().includes(q))
        );
        renderTableRows(filtered);
    } else {
        renderTableRows(uploadedData);
    }
});

// ============================================
//  📤 خروجی
// ============================================

/** CSV */
$('exportCSV').addEventListener('click', () => {
    if (!uploadedData.length) return showToast('⚠️ داده‌ای نیست', 'error');

    let csv = '\uFEFF' + headers.join(',') + '\n';
    uploadedData.forEach(row => {
        const vals = headers.map(h => {
            let v = String(row[h] ?? '');
            if (v.includes(',') || v.includes('\n') || v.includes('"'))
                v = '"' + v.replace(/"/g, '""') + '"';
            return v;
        });
        csv += vals.join(',') + '\n';
    });

    downloadFile(csv, 'text/csv;charset=utf-8', `report-${Date.now()}.csv`);
    showToast('✅ فایل CSV دانلود شد', 'success');
});

/** JSON */
$('exportJSON').addEventListener('click', () => {
    if (!uploadedData.length) return showToast('⚠️ داده‌ای نیست', 'error');

    const json = JSON.stringify({
        fileName: currentFileName,
        exportDate: new Date().toISOString(),
        count: uploadedData.length,
        data: uploadedData
    }, null, 2);

    downloadFile(json, 'application/json;charset=utf-8', `report-${Date.now()}.json`);
    showToast('✅ فایل JSON دانلود شد', 'success');
});

/** ابزار دانلود */
function downloadFile(content, type, filename) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}

// ============================================
//  🗑️ حذف داده‌ها
// ============================================

/** دکمه حذف فایل فعلی */
$('clearFile').addEventListener('click', () => {
    deleteModal.style.display = 'flex';
});

/** دکمه حذف همه از جدول */
$('deleteAll').addEventListener('click', () => {
    deleteModal.style.display = 'flex';
});

/** انصراف */
$('cancelDelete').addEventListener('click', () => {
    deleteModal.style.display = 'none';
});

/** تأیید حذف */
$('confirmDelete').addEventListener('click', () => {
    const delData = $('delData').checked;
    const delSettings = $('delSettings').checked;
    const delAll = $('delAllDatasets').checked;

    if (delData) {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_DATA);
        uploadedData = [];
        headers = [];
        filteredData = [];
        currentFileName = '';

        fileInfo.style.display = 'none';
        settingsSection.style.display = 'none';
        dashboard.style.display = 'none';
        dropZone.style.display = 'block';
        fileInput.value = '';
        searchInput.value = '';

        Object.values(charts).forEach(c => c && c.destroy());
        charts = {};
    }

    if (delSettings) {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_SETTINGS);
    }

    if (delAll) {
        localStorage.removeItem(STORAGE_KEYS.ALL_DATASETS);
        renderSavedDatasets();
    }

    updateStorageBadge();
    deleteModal.style.display = 'none';
    showToast('🗑️ حذف انجام شد', 'info');
});

// ============================================
//  💾 نوار حافظه
// ============================================

function updateStorageBadge() {
    const badge = $('storageBadge');
    const size = getStorageSize();
    const datasets = loadFromStorage(STORAGE_KEYS.ALL_DATASETS, []);
    const hasCurrent = !!loadFromStorage(STORAGE_KEYS.CURRENT_DATA);

    if (hasCurrent || datasets.length > 0) {
        badge.style.display = 'inline-block';
        $('storageInfo').textContent =
            `حافظه: ${size} KB | ${datasets.length} دیتاست ذخیره شده`;
    } else {
        badge.style.display = 'none';
    }
        }

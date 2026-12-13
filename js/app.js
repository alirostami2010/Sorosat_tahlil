// ============================================
//  📊 سیستم تحلیل اطلاعات مشتریان
// ============================================

// ===== متغیرهای سراسری =====
let uploadedData = [];    // داده‌های خام از اکسل
let headers = [];         // نام ستون‌ها
let charts = {};          // نمودارهای ذخیره شده
let filteredData = [];    // داده‌های فیلتر شده

// ===== انتخاب عناصر DOM =====
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const fileNameEl = document.getElementById('fileName');
const rowCountEl = document.getElementById('rowCount');
const clearFileBtn = document.getElementById('clearFile');
const settingsSection = document.getElementById('settingsSection');
const categoryColumn = document.getElementById('categoryColumn');
const valueColumn = document.getElementById('valueColumn');
const dateColumn = document.getElementById('dateColumn');
const textColumn = document.getElementById('textColumn');
const analyzeBtn = document.getElementById('analyzeBtn');
const dashboard = document.getElementById('dashboard');
const searchInput = document.getElementById('searchInput');
const exportCSVBtn = document.getElementById('exportCSV');

// ===== رویداد آپلود فایل =====
dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.style.background = 'rgba(255,255,255,0.3)';
    dropZone.style.borderColor = 'white';
});

dropZone.addEventListener('dragleave', () => {
    dropZone.style.background = 'rgba(255,255,255,0.15)';
    dropZone.style.borderColor = 'rgba(255,255,255,0.4)';
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.style.background = 'rgba(255,255,255,0.15)';
    dropZone.style.borderColor = 'rgba(255,255,255,0.4)';
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files[0]) processFile(e.target.files[0]);
});

// ===== پردازش فایل اکسل =====
function processFile(file) {
    const fileName = file.name;
    fileNameEl.textContent = fileName;
    fileInfo.style.display = 'flex';
    dropZone.style.display = 'none';

    const reader = new FileReader();

    reader.onload = (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });

            // خواندن اولین شیت
            const firstSheet = workbook.SheetNames[0];
            const sheet = workbook.Sheets[firstSheet];

            // تبدیل به JSON
            uploadedData = XLSX.utils.sheet_to_json(sheet, { defval: '' });

            if (uploadedData.length === 0) {
                alert('⚠️ فایل خالی است یا داده‌ای ندارد!');
                return;
            }

            // استخراج هدرها
            headers = Object.keys(uploadedData[0]);
            rowCountEl.textContent = uploadedData.length.toLocaleString('fa-IR');

            // نمایش تنظیمات
            populateSelects();
            settingsSection.style.display = 'block';

            console.log('✅ داده‌ها بارگذاری شد:', uploadedData.length, 'ردیف');
            console.log('📋 هدرها:', headers);

        } catch (error) {
            alert('❌ خطا در خواندن فایل: ' + error.message);
            console.error(error);
        }
    };

    reader.readAsArrayBuffer(file);
}

// ===== پر کردن لیست‌های انتخاب =====
function populateSelects() {
    // مقدار پیش‌فرض
    const emptyOption = '<option value="">— انتخاب کنید —</option>';

    // تشخیص خودکار نوع ستون‌ها
    const detected = detectColumnTypes();

    categoryColumn.innerHTML = emptyOption + headers.map(h =>
        `<option value="${h}" ${h === detected.category ? 'selected' : ''}>${h}</option>`
    ).join('');

    valueColumn.innerHTML = emptyOption + headers.map(h =>
        `<option value="${h}" ${h === detected.value ? 'selected' : ''}>${h}</option>`
    ).join('');

    dateColumn.innerHTML = emptyOption + headers.map(h =>
        `<option value="${h}" ${h === detected.date ? 'selected' : ''}>${h}</option>`
    ).join('');

    textColumn.innerHTML = emptyOption + headers.map(h =>
        `<option value="${h}" ${h === detected.text ? 'selected' : ''}>${h}</option>`
    ).join('');
}

// ===== تشخیص خودکار نوع ستون‌ها =====
function detectColumnTypes() {
    const result = { category: '', value: '', date: '', text: '' };

    headers.forEach(header => {
        const sample = uploadedData.slice(0, 20).map(row => row[header]);
        const numericCount = sample.filter(v => !isNaN(parseFloat(v)) && v !== '').length;
        const dateCount = sample.filter(v => isDateFormat(v)).length;
        const ratio = numericCount / sample.length;
        const dateRatio = dateCount / sample.length;

        if (dateRatio > 0.5 && !result.date) {
            result.date = header;
        } else if (ratio > 0.7 && !result.value) {
            result.value = header;
        } else if (ratio < 0.3 && !result.category) {
            // بررسی تکراری بودن مقادیر (دسته‌بندی)
            const unique = new Set(sample).size;
            if (unique < sample.length && !result.category) {
                result.category = header;
            } else if (!result.text) {
                result.text = header;
            }
        }
    });

    return result;
}

// ===== تشخیص فرمت تاریخ =====
function isDateFormat(value) {
    if (!value) return false;
    const str = String(value).trim();
    // فرمت‌های رایج
    const patterns = [
        /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/,  // 2024-01-15
        /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/,  // 15/01/2024
        /^\d{4}\/\d{2}\/\d{2}$/,          // 1402/01/15
    ];
    return patterns.some(p => p.test(str)) || !isNaN(Date.parse(str));
}

// ===== شروع تحلیل =====
analyzeBtn.addEventListener('click', () => {
    const category = categoryColumn.value;
    const value = valueColumn.value;
    const date = dateColumn.value;
    const text = textColumn.value;

    if (!value) {
        alert('⚠️ لطفاً حداقل ستون مقدار عددی را انتخاب کنید!');
        return;
    }

    // آماده‌سازی داده‌ها
    filteredData = uploadedData.map(row => ({
        category: category ? String(row[category] || 'نامشخص') : '',
        value: parseFloat(String(row[value]).replace(/,/g, '')) || 0,
        date: date ? parseDate(row[date]) : null,
        text: text ? String(row[text] || '') : '',
        raw: row
    }));

    // نمایش داشبورد
    dashboard.style.display = 'block';
    dashboard.scrollIntoView({ behavior: 'smooth' });

    // اجرا
    updateStats();
    updateCharts(category, date);
    buildTable(headers);
});

// ===== پارس تاریخ =====
function parseDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return isNaN(date.getTime()) ? null : date;
}

// ===== به‌روزرسانی آمار =====
function updateStats() {
    const values = filteredData.map(d => d.value);
    const total = values.length;
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = total > 0 ? sum / total : 0;
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 0;

    animateNumber('statTotal', total);
    animateNumber('statSum', sum);
    animateNumber('statAvg', Math.round(avg));
    animateNumber('statMin', min);
    animateNumber('statMax', max);
}

// ===== انیمیشن شمارنده =====
function animateNumber(elementId, target) {
    const el = document.getElementById(elementId);
    const duration = 800;
    const start = 0;
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // easeOutCubic
        const ease = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(start + (target - start) * ease);
        el.textContent = current.toLocaleString('fa-IR');

        if (progress < 1) requestAnimationFrame(update);
    }

    requestAnimationFrame(update);
}

// ===== نمودارها =====
function updateCharts(categoryCol, dateCol) {
    // رنگ‌های زیبا
    const colors = [
        '#4a90d9', '#27ae60', '#f39c12', '#e74c3c',
        '#8e44ad', '#1abc9c', '#e67e22', '#34495e',
        '#d35400', '#c0392b', '#2980b9', '#2ecc71'
    ];

    // ۱) نمودار دایره‌ای
    if (categoryCol) {
        const categoryMap = {};
        filteredData.forEach(d => {
            categoryMap[d.category] = (categoryMap[d.category] || 0) + d.value;
        });

        const pieLabels = Object.keys(categoryMap);
        const pieValues = Object.values(categoryMap);
        const pieColors = pieLabels.map((_, i) => colors[i % colors.length]);

        // حذف نمودار قبلی
        if (charts.pie) charts.pie.destroy();

        charts.pie = new Chart(document.getElementById('pieChart'), {
            type: 'pie',
            data: {
                labels: pieLabels,
                datasets: [{
                    data: pieValues,
                    backgroundColor: pieColors,
                    borderWidth: 2,
                    borderColor: '#fff'
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { font: { size: 13 } }
                    },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => {
                                const total = pieValues.reduce((a, b) => a + b, 0);
                                const percent = ((ctx.raw / total) * 100).toFixed(1);
                                return `${ctx.label}: ${ctx.raw.toLocaleString('fa-IR')} (${percent}%)`;
                            }
                        }
                    }
                }
            }
        });

        // ۲) نمودار میله‌ای
        if (charts.bar) charts.bar.destroy();

        charts.bar = new Chart(document.getElementById('barChart'), {
            type: 'bar',
            data: {
                labels: pieLabels,
                datasets: [{
                    label: 'مقدار',
                    data: pieValues,
                    backgroundColor: pieColors.map(c => c + 'cc'),
                    borderColor: pieColors,
                    borderWidth: 2,
                    borderRadius: 8
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        grid: { color: '#f0f0f0' }
                    },
                    x: {
                        grid: { display: false }
                    }
                }
            }
        });
    }

    // ۳) نمودار خطی (روند زمانی)
    if (dateCol) {
        const dateMap = {};
        filteredData
            .filter(d => d.date)
            .forEach(d => {
                const key = `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, '0')}`;
                dateMap[key] = (dateMap[key] || 0) + d.value;
            });

        const dateLabels = Object.keys(dateMap).sort();
        const dateValues = dateLabels.map(k => dateMap[k]);

        if (dateLabels.length > 0) {
            if (charts.line) charts.line.destroy();

            charts.line = new Chart(document.getElementById('lineChart'), {
                type: 'line',
                data: {
                    labels: dateLabels,
                    datasets: [{
                        label: 'روند زمانی',
                        data: dateValues,
                        borderColor: '#667eea',
                        backgroundColor: 'rgba(102, 126, 234, 0.1)',
                        borderWidth: 3,
                        fill: true,
                        tension: 0.4,
                        pointBackgroundColor: '#667eea',
                        pointRadius: 5,
                        pointHoverRadius: 8
                    }]
                },
                options: {
                    responsive: true,
                    plugins: {
                        legend: { display: false }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            grid: { color: '#f0f0f0' }
                        },
                        x: {
                            grid: { display: false }
                        }
                    }
                }
            });
        }
    }
}

// ===== ساخت جدول =====
function buildTable(cols) {
    const thead = document.getElementById('tableHead');
    const tbody = document.getElementById('tableBody');

    // هدر جدول
    thead.innerHTML = `<tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>`;

    // بدنه جدول
    renderTableRows(uploadedData);
}

// ===== رندر سطرهای جدول =====
function renderTableRows(data) {
    const tbody = document.getElementById('tableBody');
    const limit = 200; // نمایش حداکثر ۲۰۰ سطر
    const displayData = data.slice(0, limit);

    tbody.innerHTML = displayData.map(row =>
        `<tr>${headers.map(h => {
            let val = row[h];
            // فرمت اعداد
            if (!isNaN(parseFloat(val)) && val !== '') {
                val = parseFloat(val).toLocaleString('fa-IR');
            }
            return `<td>${val}</td>`;
        }).join('')}</tr>`
    ).join('');

    if (data.length > limit) {
        tbody.innerHTML += `<tr><td colspan="${headers.length}" style="text-align:center; padding:20px; color:#999;">
            ⚠️ ${data.length - limit} ردیف دیگر نمایش داده نشد (حداکثر ${limit} ردیف نمایش داده می‌شود)
        </td></tr>`;
    }
}

// ===== جستجو =====
searchInput.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase().trim();
    if (!query) {
        renderTableRows(uploadedData);
        return;
    }

    const filtered = uploadedData.filter(row =>
        headers.some(h => String(row[h]).toLowerCase().includes(query))
    );

    renderTableRows(filtered);
});

// ===== خروجی CSV =====
exportCSVBtn.addEventListener('click', () => {
    if (uploadedData.length === 0) {
        alert('⚠️ ابتدا فایل بارگذاری کنید!');
        return;
    }

    let csv = '\uFEFF' + headers.join(',') + '\n'; // BOM برای فارسی

    uploadedData.forEach(row => {
        const values = headers.map(h => {
            let val = String(row[h] || '');
            // اگر شامل کاما یا اینتر است، بین " " قرار بگیرد
            if (val.includes(',') || val.includes('\n') || val.includes('"')) {
                val = '"' + val.replace(/"/g, '""') + '"';
            }
            return val;
        });
        csv += values.join(',') + '\n';
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `customer-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
});

// ===== پاک کردن فایل =====
clearFileBtn.addEventListener('click', () => {
    uploadedData = [];
    headers = [];
    filteredData = [];
    fileInfo.style.display = 'none';
    settingsSection.style.display = 'none';
    dashboard.style.display = 'none';
    dropZone.style.display = 'block';
    fileInput.value = '';
    searchInput.value = '';

    // حذف نمودارها
    Object.values(charts).forEach(c => c && c.destroy());
    charts = {};
});

// ===== پیام خوش‌آمد =====
console.log('🚀 سیستم تحلیل مشتریان آماده است');
console.log('📄 فایل اکسل خود را بارگذاری کنید...');

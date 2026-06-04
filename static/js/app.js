/**
 * CodeAlpha Data Visualizer — Frontend Logic
 * Manages UI interactions, dataset state, Chart.js integrations, API calls, and the Storyteller board.
 */

// ── GLOBAL APPLICATION STATE ──
let state = {
    activeDatasetId: null,
    filename: "",
    columns: [],
    numericColumns: [],
    categoricalColumns: [],
    profile: null,
    columnData: {}, // Cache of loaded column arrays
    storySlides: [] // Array of { id, type, title, description, imageSrc }
};

let chartInstance = null;

// Neon colors for Chart.js
const PALETTES = {
    neon_blue: {
        bg: ['rgba(0, 240, 255, 0.4)', 'rgba(31, 111, 235, 0.4)', 'rgba(13, 65, 157, 0.4)'],
        border: ['rgba(0, 240, 255, 1)', 'rgba(31, 111, 235, 1)', 'rgba(13, 65, 157, 1)']
    },
    cyberpunk: {
        bg: ['rgba(255, 0, 127, 0.4)', 'rgba(0, 240, 255, 0.4)', 'rgba(255, 174, 0, 0.4)', 'rgba(123, 44, 191, 0.4)'],
        border: ['rgba(255, 0, 127, 1)', 'rgba(0, 240, 255, 1)', 'rgba(255, 174, 0, 1)', 'rgba(123, 44, 191, 1)']
    },
    emerald: {
        bg: ['rgba(57, 211, 83, 0.4)', 'rgba(46, 160, 67, 0.4)', 'rgba(35, 134, 54, 0.4)'],
        border: ['rgba(57, 211, 83, 1)', 'rgba(46, 160, 67, 1)', 'rgba(35, 134, 54, 1)']
    }
};

// ── EVENT LISTENERS INITIALIZATION ──
document.addEventListener("DOMContentLoaded", () => {
    initTabs();
    initUploadAndSamples();
    initCleaningForm();
    initChartStudio();
    initSeabornStudio();
    initStoryteller();
});

// ── TOAST NOTIFICATIONS ──
function showToast(message, isError = false) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    if (isError) {
        toast.classList.add("error");
    } else {
        toast.classList.remove("error");
    }
    toast.classList.remove("hidden");
    
    setTimeout(() => {
        toast.classList.add("hidden");
    }, 4000);
}

// ── TAB MANAGEMENT ──
const PAGE_INFOS = {
    "tab-dashboard": { title: "Visual Analytics Dashboard", subtitle: "Overview of the currently loaded dataset" },
    "tab-studio": { title: "Interactive Chart Studio", subtitle: "Build customizable graphs using direct variable mappings" },
    "tab-seaborn": { title: "Advanced Plots Engine", subtitle: "Compile advanced publication-quality plots from python's Seaborn" },
    "tab-storyteller": { title: "Compelling Data Stories", subtitle: "Organize visual insights and text annotations into an evidence-based narrative" },
    "tab-portfolio": { title: "Portfolio Hub", subtitle: "Load pre-packaged datasets and discover powerful visual stories" }
};

function initTabs() {
    const navItems = document.querySelectorAll(".nav-item");
    const panels = document.querySelectorAll(".tab-panel");
    const titleEl = document.getElementById("page-title");
    const subtitleEl = document.getElementById("page-subtitle");

    navItems.forEach(item => {
        item.addEventListener("click", (e) => {
            e.preventDefault();
            const tabId = item.getAttribute("data-tab");

            // Deactivate all
            navItems.forEach(n => n.classList.remove("active"));
            panels.forEach(p => p.classList.remove("active"));

            // Activate current
            item.classList.add("active");
            document.getElementById(tabId).classList.add("active");

            // Update title
            const info = PAGE_INFOS[tabId] || { title: "Data Studio", subtitle: "Data analytics workspace" };
            titleEl.textContent = info.title;
            subtitleEl.textContent = info.subtitle;
        });
    });
}

// ── INGESTION, DRAG & DROP, PORTFOLIO SAMPLES ──
function initUploadAndSamples() {
    const fileUploader = document.getElementById("file-uploader");
    const triggerUpload = document.getElementById("btn-trigger-upload");
    const selectSample = document.getElementById("select-sample-dataset");
    const dropzone = document.getElementById("dropzone");
    const demoLoadBtn = document.getElementById("btn-load-demo-data");

    // Load available sample names
    fetchSamples();

    // Click triggers file selector
    triggerUpload.addEventListener("click", () => fileUploader.click());
    fileUploader.addEventListener("change", (e) => {
        if (e.target.files.length > 0) {
            uploadFile(e.target.files[0]);
        }
    });

    // Curated portfolio triggers
    document.querySelectorAll(".btn-load-portfolio").forEach(btn => {
        btn.addEventListener("click", () => {
            const filename = btn.getAttribute("data-filename");
            loadSample(filename);
        });
    });

    selectSample.addEventListener("change", (e) => {
        if (e.target.value) {
            loadSample(e.target.value);
        }
    });

    demoLoadBtn.addEventListener("click", () => {
        loadSample("global_temperatures.csv");
    });

    // Drag and Drop
    window.addEventListener("dragenter", (e) => {
        e.preventDefault();
        dropzone.classList.add("active");
    });

    dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
    });

    dropzone.addEventListener("dragleave", (e) => {
        e.preventDefault();
        // Only remove if we leave the window dropzone boundaries
        if (e.relatedTarget === null || !dropzone.contains(e.relatedTarget)) {
            dropzone.classList.remove("active");
        }
    });

    dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("active");
        if (e.dataTransfer.files.length > 0) {
            uploadFile(e.dataTransfer.files[0]);
        }
    });
}

async function fetchSamples() {
    try {
        const res = await fetch("/api/samples");
        const data = await res.json();
        const select = document.getElementById("select-sample-dataset");
        
        select.innerHTML = '<option value="">-- Load Portfolio Dataset --</option>';
        data.samples.forEach(file => {
            const opt = document.createElement("option");
            opt.value = file;
            opt.textContent = file.replace(/_/g, " ");
            select.appendChild(opt);
        });
    } catch (err) {
        console.error("Failed to load sample list:", err);
    }
}

async function uploadFile(file) {
    const formData = new FormData();
    formData.append("file", file);

    showToast(`Uploading ${file.name}...`);
    try {
        const res = await fetch("/api/upload", {
            method: "POST",
            body: formData
        });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        
        onDatasetLoaded(data);
        showToast("Dataset successfully loaded!");
    } catch (err) {
        showToast(`Upload failed: ${err.message}`, true);
    }
}

async function loadSample(filename) {
    const formData = new FormData();
    formData.append("filename", filename);

    showToast(`Loading sample dataset: ${filename}...`);
    try {
        const res = await fetch("/api/load-sample", {
            method: "POST",
            body: formData
        });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();

        onDatasetLoaded(data);
        showToast(`${filename.replace(/_/g, " ")} loaded successfully.`);

        // Navigate back to Dashboard Overview
        document.getElementById("nav-btn-dashboard").click();
    } catch (err) {
        showToast(`Loading failed: ${err.message}`, true);
    }
}

// ── ON DATASET SUCCESSFUL INGESTION ──
function onDatasetLoaded(data) {
    state.activeDatasetId = data.dataset_id;
    state.filename = data.filename;
    state.columns = data.columns;
    state.numericColumns = data.numeric_columns;
    state.categoricalColumns = data.categorical_columns;
    state.profile = data.profile;
    state.columnData = {}; // Reset cache

    // Update Overview Stats cards
    document.getElementById("meta-filename").textContent = state.filename;
    document.getElementById("meta-rows").textContent = state.profile.rows.toLocaleString();
    document.getElementById("meta-cols").textContent = state.profile.columns_count;
    document.getElementById("meta-size").textContent = `${state.profile.memory_usage_kb.toFixed(1)} KB`;

    // Populate Column specifications table
    const tableBody = document.querySelector("#table-columns-schema tbody");
    tableBody.innerHTML = "";
    
    const cleanSelectCol = document.getElementById("clean-select-column");
    cleanSelectCol.innerHTML = '<option value="">-- Choose Column --</option>';

    state.profile.columns.forEach(col => {
        const tr = document.createElement("tr");
        
        const nameTd = document.createElement("td");
        nameTd.innerHTML = `<strong>${col.name}</strong>`;
        
        const typeTd = document.createElement("td");
        typeTd.innerHTML = `<span class="column-pill ${col.type}">${col.type}</span> <code style="font-size:10px; color:var(--text-muted)">(${col.raw_type})</code>`;

        const uniqueTd = document.createElement("td");
        uniqueTd.textContent = col.unique_count.toLocaleString();

        const missingTd = document.createElement("td");
        missingTd.textContent = `${col.null_count.toLocaleString()} (${col.null_percentage}%)`;
        if (col.null_count > 0) {
            missingTd.style.color = "var(--accent-amber)";
        }

        const actionTd = document.createElement("td");
        const dropBtn = document.createElement("button");
        dropBtn.className = "trash-btn";
        dropBtn.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
        dropBtn.title = "Drop column";
        dropBtn.addEventListener("click", () => applyCleaningOperation("drop_column", col.name));
        actionTd.appendChild(dropBtn);

        tr.appendChild(nameTd);
        tr.appendChild(typeTd);
        tr.appendChild(uniqueTd);
        tr.appendChild(missingTd);
        tr.appendChild(actionTd);

        tableBody.appendChild(tr);

        // Populate cleaning select option
        const opt = document.createElement("option");
        opt.value = col.name;
        opt.textContent = col.name;
        cleanSelectCol.appendChild(opt);
    });

    // Populate selectors for Interactive Chart Studio
    populateStudioSelectors();

    // Populate selectors for Seaborn Studio
    populateSeabornSelectors();

    // Toggle Empty state/Populated layouts
    document.getElementById("dashboard-empty-state").classList.add("hidden");
    document.getElementById("dashboard-content").classList.remove("hidden");
}

// ── DATA CLEANING INTERFACE ──
function initCleaningForm() {
    const cleanSelectOp = document.getElementById("clean-select-op");
    const groupCleanMethod = document.getElementById("group-clean-method");
    const groupCleanValue = document.getElementById("group-clean-value");
    const cleanSelectMethod = document.getElementById("clean-select-method");
    const form = document.getElementById("form-clean-data");

    cleanSelectOp.addEventListener("change", (e) => {
        const val = e.target.value;
        if (val === "fill_na") {
            groupCleanMethod.classList.remove("hidden");
            // Trigger check for custom val
            cleanSelectMethod.dispatchEvent(new Event("change"));
        } else {
            groupCleanMethod.classList.add("hidden");
            groupCleanValue.classList.add("hidden");
        }
    });

    cleanSelectMethod.addEventListener("change", (e) => {
        if (e.target.value === "custom") {
            groupCleanValue.classList.remove("hidden");
        } else {
            groupCleanValue.classList.add("hidden");
        }
    });

    form.addEventListener("submit", (e) => {
        e.preventDefault();
        const op = cleanSelectOp.value;
        const col = document.getElementById("clean-select-column").value;
        const method = cleanSelectMethod.value;
        const customVal = document.getElementById("clean-input-value").value;

        applyCleaningOperation(op, col, method, customVal);
    });
}

async function applyCleaningOperation(op, column = null, method = null, val = null) {
    if (!state.activeDatasetId) return;

    const formData = new FormData();
    formData.append("operation", op);
    formData.append("dataset_id", state.activeDatasetId);
    if (column) formData.append("column", column);
    if (method) formData.append("method", method);
    if (val) formData.append("value", val);

    showToast("Running cleaning operations...");
    try {
        const res = await fetch("/api/clean", {
            method: "POST",
            body: formData
        });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        
        onDatasetLoaded(data);
        showToast("Data cleaned successfully.");
    } catch (err) {
        showToast(`Cleaning failed: ${err.message}`, true);
    }
}

// ── INTERACTIVE CHART STUDIO (TABLEAU STYLE) ──
function populateStudioSelectors() {
    const selectX = document.getElementById("studio-select-x");
    const selectY = document.getElementById("studio-select-y");

    selectX.innerHTML = "";
    selectY.innerHTML = '<option value="">-- None (Count Frequency) --</option>';

    state.columns.forEach(col => {
        const optX = document.createElement("option");
        optX.value = col;
        optX.textContent = col;
        selectX.appendChild(optX);

        const optY = document.createElement("option");
        optY.value = col;
        optY.textContent = col;
        selectY.appendChild(optY);
    });

    // Auto select first numeric column for Y, and categorical/datetime for X if possible
    if (state.numericColumns.length > 0) {
        selectY.value = state.numericColumns[0];
    }
    if (state.categoricalColumns.length > 0) {
        selectX.value = state.categoricalColumns[0];
    } else if (state.columns.length > 0) {
        selectX.value = state.columns[0];
    }
}

function initChartStudio() {
    const btnGenerate = document.getElementById("btn-studio-generate");
    const chartTypeSelect = document.getElementById("studio-chart-type");
    const selectY = document.getElementById("studio-select-y");
    const groupAgg = document.getElementById("studio-group-aggregate");
    const saveStoryBtn = document.getElementById("btn-studio-save-story");
    const exportPngBtn = document.getElementById("btn-export-studio-png");

    chartTypeSelect.addEventListener("change", () => {
        const type = chartTypeSelect.value;
        if (type === "scatter" || type === "bubble") {
            groupAgg.classList.add("hidden");
        } else {
            // Only aggregate if we group categorical variables
            groupAgg.classList.remove("hidden");
        }
    });

    selectY.addEventListener("change", () => {
        const hasY = selectY.value !== "";
        if (!hasY) {
            groupAgg.classList.add("hidden");
        } else if (chartTypeSelect.value !== "scatter") {
            groupAgg.classList.remove("hidden");
        }
    });

    btnGenerate.addEventListener("click", () => renderInteractiveChart());
    
    saveStoryBtn.addEventListener("click", () => {
        if (!chartInstance) {
            showToast("No active chart to save. Render a chart first.", true);
            return;
        }
        const img64 = chartInstance.toBase64Image();
        const type = chartTypeSelect.value;
        const xCol = document.getElementById("studio-select-x").value;
        const yCol = selectY.value || "Records Frequency";
        
        saveSlide({
            type: "Interactive Studio",
            title: `Interactive ${type.toUpperCase()} Chart`,
            description: `Showing relationship between ${yCol} and ${xCol} from dataset: ${state.filename}`,
            imageSrc: img64
        });
    });

    exportPngBtn.addEventListener("click", () => {
        if (!chartInstance) return;
        const a = document.createElement("a");
        a.href = chartInstance.toBase64Image();
        a.download = `interactive_chart_${Date.now()}.png`;
        a.click();
    });
}

// Client-side helper stats calculation
function computeDescriptiveStats(xArr, yArr = null) {
    if (!xArr || xArr.length === 0) return [];
    
    const insights = [];
    
    // Numeric X analysis
    const numericX = xArr.filter(v => typeof v === 'number' && !isNaN(v));
    if (numericX.length > 0) {
        const meanX = numericX.reduce((a,b)=>a+b, 0) / numericX.length;
        const minX = Math.min(...numericX);
        const maxX = Math.max(...numericX);
        insights.push({
            label: "X Variable Average",
            text: `Average values stand at <strong>${meanX.toFixed(2)}</strong> (range: ${minX.toFixed(1)} to ${maxX.toFixed(1)}).`,
            class: ""
        });
    }

    if (yArr && yArr.length > 0) {
        const numericY = yArr.filter(v => typeof v === 'number' && !isNaN(v));
        if (numericY.length > 0) {
            const meanY = numericY.reduce((a,b)=>a+b, 0) / numericY.length;
            const minY = Math.min(...numericY);
            const maxY = Math.max(...numericY);
            insights.push({
                label: "Y Variable Average",
                text: `Average of Y variable stands at <strong>${meanY.toFixed(2)}</strong>. Measured values range from ${minY.toFixed(1)} to ${maxY.toFixed(1)}.`,
                class: "green"
            });

            // Calculate Pearson Correlation
            if (numericX.length === numericY.length && numericX.length > 2) {
                const r = getPearsonCorrelation(numericX, numericY);
                let strength = "weak";
                let direction = "positive";
                if (Math.abs(r) > 0.7) strength = "strong";
                else if (Math.abs(r) > 0.4) strength = "moderate";
                if (r < 0) direction = "negative";

                insights.push({
                    label: "Correlation Coef",
                    text: `Pearson correlation coef <strong>r = ${r.toFixed(3)}</strong> indicates a <strong>${strength} ${direction}</strong> linear association.`,
                    class: Math.abs(r) > 0.5 ? "amber" : ""
                });
            }
        }
    }

    return insights;
}

function getPearsonCorrelation(x, y) {
    let shortestLength = Math.min(x.length, y.length);
    let xy = [];
    let x2 = [];
    let y2 = [];
    for(let i=0; i<shortestLength; i++) {
        xy.push(x[i] * y[i]);
        x2.push(x[i] * x[i]);
        y2.push(y[i] * y[i]);
    }
    let sum_x = x.reduce((a,b)=>a+b, 0);
    let sum_y = y.reduce((a,b)=>a+b, 0);
    let sum_xy = xy.reduce((a,b)=>a+b, 0);
    let sum_x2 = x2.reduce((a,b)=>a+b, 0);
    let sum_y2 = y2.reduce((a,b)=>a+b, 0);
    let step1 = (shortestLength * sum_xy) - (sum_x * sum_y);
    let step2 = (shortestLength * sum_x2) - (sum_x * sum_x);
    let step3 = (shortestLength * sum_y2) - (sum_y * sum_y);
    let step4 = Math.sqrt(step2 * step3);
    if(step4 == 0) return 0;
    return step1 / step4;
}

async function renderInteractiveChart() {
    if (!state.activeDatasetId) return;

    const chartType = document.getElementById("studio-chart-type").value;
    const xCol = document.getElementById("studio-select-x").value;
    const yCol = document.getElementById("studio-select-y").value;
    const aggMethod = document.getElementById("studio-select-agg").value;
    const colorPalette = document.getElementById("studio-select-color").value;

    showToast("Calculating data coordinates...");

    try {
        // Fetch raw arrays of variables
        const colsParam = yCol ? `${xCol},${yCol}` : xCol;
        const res = await fetch(`/api/column-data?columns=${encodeURIComponent(colsParam)}&dataset_id=${state.activeDatasetId}`);
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();

        const xData = data[xCol];
        const yData = yCol ? data[yCol] : null;

        // Perform visual mapping
        let chartLabels = [];
        let chartPoints = [];
        
        if (chartType === "scatter") {
            // Plot direct points
            chartPoints = xData.map((val, idx) => ({ x: val, y: yData[idx] }));
        } else {
            // Aggregate values group by X
            const groups = {};
            xData.forEach((xVal, idx) => {
                const groupName = xVal === null ? "Null/Empty" : String(xVal);
                if (!groups[groupName]) groups[groupName] = [];
                
                if (yData) {
                    const yVal = parseFloat(yData[idx]);
                    if (!isNaN(yVal)) groups[groupName].push(yVal);
                } else {
                    groups[groupName].push(1); // Record frequency
                }
            });

            // Calculate aggregates
            chartLabels = Object.keys(groups);
            chartPoints = chartLabels.map(label => {
                const vals = groups[label];
                if (vals.length === 0) return 0;
                
                if (aggMethod === "sum") {
                    return vals.reduce((a,b)=>a+b, 0);
                } else if (aggMethod === "mean") {
                    return vals.reduce((a,b)=>a+b, 0) / vals.length;
                } else if (aggMethod === "count") {
                    return vals.length;
                } else if (aggMethod === "min") {
                    return Math.min(...vals);
                } else if (aggMethod === "max") {
                    return Math.max(...vals);
                }
                return 0;
            });
        }

        // Render using ChartJS
        const ctx = document.getElementById("studio-chart-canvas").getContext("2d");
        
        if (chartInstance) {
            chartInstance.destroy();
        }

        // Theme colors mapping
        const palette = PALETTES[colorPalette] || PALETTES.neon_blue;
        const bgColors = chartLabels.map((_, i) => palette.bg[i % palette.bg.length]);
        const borderColors = chartLabels.map((_, i) => palette.border[i % palette.border.length]);

        const chartConfig = {
            type: chartType === "scatter" ? "scatter" : chartType,
            data: {
                labels: chartType === "scatter" ? null : chartLabels,
                datasets: [{
                    label: yCol ? `${aggMethod.toUpperCase()}(${yCol})` : "Record Count",
                    data: chartPoints,
                    backgroundColor: chartType === "scatter" ? palette.bg[0] : bgColors,
                    borderColor: chartType === "scatter" ? palette.border[0] : borderColors,
                    borderWidth: 1.5,
                    tension: 0.2, // smoothing line chart
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        labels: { color: "#e6edf3" }
                    }
                },
                scales: {
                    x: {
                        grid: { color: "#222a36" },
                        ticks: { color: "#8b949e" },
                        title: { display: true, text: xCol, color: "#e6edf3" }
                    },
                    y: {
                        grid: { color: "#222a36" },
                        ticks: { color: "#8b949e" },
                        title: { display: true, text: yCol || "Frequency", color: "#e6edf3" }
                    }
                }
            }
        };

        chartInstance = new Chart(ctx, chartConfig);

        // Update Headers
        document.getElementById("studio-chart-title").textContent = `${chartType.toUpperCase()} Visual: ${yCol || "Counts"} by ${xCol}`;
        document.getElementById("studio-chart-desc").textContent = `Plotting aggregated ${aggMethod} values across columns`;

        // Calculate and render AI insights list
        const insightsBody = document.getElementById("studio-insights-body");
        insightsBody.innerHTML = "";
        
        const insights = computeDescriptiveStats(xData, yData);
        if (insights.length === 0) {
            insightsBody.innerHTML = '<p class="insight-placeholder">No insights found. Try selecting numerical Y and X parameters.</p>';
        } else {
            const ul = document.createElement("ul");
            ul.className = "insight-list";
            
            insights.forEach(item => {
                const li = document.createElement("li");
                li.className = `insight-item ${item.class}`;
                li.innerHTML = `
                    <i class="fa-solid fa-lightbulb insight-icon"></i>
                    <div class="insight-text">
                        <strong>${item.label}:</strong>
                        <span>${item.text}</span>
                    </div>
                `;
                ul.appendChild(li);
            });
            insightsBody.appendChild(ul);
        }

        showToast("Chart updated successfully!");
    } catch (err) {
        showToast(`Chart update failed: ${err.message}`, true);
    }
}

// ── SEABORN ADVANCED PLOTS ENGINE ──
function populateSeabornSelectors() {
    const selectX = document.getElementById("sns-select-x");
    const selectY = document.getElementById("sns-select-y");
    const selectHue = document.getElementById("sns-select-hue");

    selectX.innerHTML = "";
    selectY.innerHTML = "";
    selectHue.innerHTML = '<option value="">-- None --</option>';

    state.columns.forEach(col => {
        const optX = document.createElement("option");
        optX.value = col;
        optX.textContent = col;
        selectX.appendChild(optX);

        const optY = document.createElement("option");
        optY.value = col;
        optY.textContent = col;
        selectY.appendChild(optY);

        const optHue = document.createElement("option");
        optHue.value = col;
        optHue.textContent = col;
        selectHue.appendChild(optHue);
    });

    // Auto selects
    if (state.numericColumns.length > 0) {
        selectX.value = state.numericColumns[0];
        if (state.numericColumns.length > 1) {
            selectY.value = state.numericColumns[1];
        }
    }
    if (state.categoricalColumns.length > 0) {
        selectHue.value = state.categoricalColumns[0];
    }
}

function initSeabornStudio() {
    const plotTypeSelect = document.getElementById("sns-plot-type");
    const selectX = document.getElementById("sns-select-x");
    const selectY = document.getElementById("sns-select-y");
    const selectHue = document.getElementById("sns-select-hue");
    const selectPalette = document.getElementById("sns-select-palette");
    
    const groupX = document.getElementById("sns-group-x");
    const groupY = document.getElementById("sns-group-y");
    const groupHue = document.getElementById("sns-group-hue");
    
    const renderBtn = document.getElementById("btn-sns-generate");
    const saveStoryBtn = document.getElementById("btn-sns-save-story");
    const exportPngBtn = document.getElementById("btn-export-sns-png");
    const imgOutput = document.getElementById("sns-img-output");

    plotTypeSelect.addEventListener("change", () => {
        const val = plotTypeSelect.value;
        // Adjust control groups depending on plot type
        if (val === "pairplot") {
            groupX.classList.add("hidden");
            groupY.classList.add("hidden");
            groupHue.classList.remove("hidden");
        } else if (val === "heatmap") {
            groupX.classList.add("hidden");
            groupY.classList.add("hidden");
            groupHue.classList.add("hidden");
        } else if (val === "violin" || val === "box") {
            groupX.classList.remove("hidden");
            groupY.classList.remove("hidden");
            groupHue.classList.remove("hidden");
        } else if (val === "jointplot" || val === "scatter" || val === "line") {
            groupX.classList.remove("hidden");
            groupY.classList.remove("hidden");
            groupHue.classList.remove("hidden");
        }
    });

    renderBtn.addEventListener("click", async () => {
        if (!state.activeDatasetId) return;

        const loader = document.getElementById("sns-loader");
        loader.classList.remove("hidden");
        showToast("Generating server seaborn visual...");

        const plotType = plotTypeSelect.value;
        const x = selectX.value;
        const y = selectY.value;
        const hue = selectHue.value;
        const palette = selectPalette.value;

        // Build query string
        let url = `/api/seaborn-plot?plot_type=${plotType}&palette=${palette}&dataset_id=${state.activeDatasetId}`;
        if (groupX.className.indexOf("hidden") === -1 && x) url += `&x_col=${encodeURIComponent(x)}`;
        if (groupY.className.indexOf("hidden") === -1 && y) url += `&y_col=${encodeURIComponent(y)}`;
        if (groupHue.className.indexOf("hidden") === -1 && hue) url += `&hue_col=${encodeURIComponent(hue)}`;

        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(await res.text());
            const blob = await res.blob();
            
            const objUrl = URL.createObjectURL(blob);
            imgOutput.src = objUrl;
            imgOutput.onload = () => {
                loader.classList.add("hidden");
                showToast("Seaborn figure updated!");
            };
        } catch (err) {
            loader.classList.add("hidden");
            showToast(`Plot generation failed: ${err.message}`, true);
        }
    });

    saveStoryBtn.addEventListener("click", () => {
        const src = imgOutput.src;
        if (src.indexOf("data:image/svg+xml") === 0) {
            showToast("No active plot found. Generate a plot first.", true);
            return;
        }

        const type = plotTypeSelect.value;
        
        saveSlide({
            type: "Seaborn Visual",
            title: `Advanced Seaborn ${type.toUpperCase()}`,
            description: `Aggregated statistical plot generated on server. Variables: ${selectX.value} & ${selectY.value}`,
            imageSrc: src
        });
    });

    exportPngBtn.addEventListener("click", () => {
        const src = imgOutput.src;
        if (src.indexOf("data:image/svg+xml") === 0) return;
        const a = document.createElement("a");
        a.href = src;
        a.download = `seaborn_plot_${Date.now()}.png`;
        a.click();
    });
}

// ── DATA STORYTELLER ──
function initStoryteller() {
    const clearBtn = document.getElementById("btn-story-clear-all");
    const exportPdfBtn = document.getElementById("btn-story-export-pdf");

    clearBtn.addEventListener("click", () => {
        state.storySlides = [];
        renderStorySlides();
        showToast("Storyboard cleared.");
    });

    exportPdfBtn.addEventListener("click", () => {
        if (state.storySlides.length === 0) {
            showToast("No slides in storyboard. Save charts first.", true);
            return;
        }
        // Save current input values into text variables before print
        state.storySlides.forEach(slide => {
            const titleInput = document.getElementById(`slide-title-${slide.id}`);
            const descArea = document.getElementById(`slide-desc-${slide.id}`);
            if (titleInput) slide.title = titleInput.value;
            if (descArea) slide.description = descArea.value;
        });

        // Trigger native print flow (CSS has page breakpoints for premium reports layout)
        window.print();
    });
}

function saveSlide(slide) {
    slide.id = "slide-" + Date.now();
    state.storySlides.push(slide);
    renderStorySlides();
    showToast("Visual elements saved to storyteller!");
}

function deleteSlide(id) {
    state.storySlides = state.storySlides.filter(s => s.id !== id);
    renderStorySlides();
}

function renderStorySlides() {
    const listEl = document.getElementById("story-snapshots-list");
    const viewportEl = document.getElementById("storyboard-slides-viewport");

    // Sidebar small cards
    listEl.innerHTML = "";
    if (state.storySlides.length === 0) {
        listEl.innerHTML = '<p class="element-placeholder">No story elements saved. Go to Chart Studio or Advanced Plots and click "Save to Storyteller" to add slides.</p>';
    } else {
        state.storySlides.forEach(slide => {
            const div = document.createElement("div");
            div.className = "story-element-card";
            div.innerHTML = `
                <div class="story-element-header">
                    <span class="story-element-type">${slide.type}</span>
                    <button class="trash-btn" onclick="deleteSlide('${slide.id}')"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="story-element-preview">
                    <img src="${slide.imageSrc}" alt="Preview">
                </div>
                <div style="font-weight:600; font-size:11px; text-overflow:ellipsis; overflow:hidden; white-space:nowrap;">${slide.title}</div>
            `;
            listEl.appendChild(div);
        });
    }

    // Storyboard layout slides editor
    viewportEl.innerHTML = "";
    if (state.storySlides.length === 0) {
        viewportEl.innerHTML = `
            <div class="slide-empty-state">
                <i class="fa-solid fa-images"></i>
                <h4>Your Storyboard is empty</h4>
                <p>Compile saved visualizations together with custom findings. Supports rich text annotations to build evidence-driven reports.</p>
            </div>
        `;
    } else {
        state.storySlides.forEach(slide => {
            const slideEl = document.createElement("div");
            slideEl.className = "story-slide";
            
            slideEl.innerHTML = `
                <div class="slide-visual-zone">
                    <img src="${slide.imageSrc}" alt="Visual">
                </div>
                <div class="slide-info-zone">
                    <div>
                        <div class="slide-meta-type">${slide.type}</div>
                        <input type="text" class="slide-title-input" id="slide-title-${slide.id}" value="${slide.title}">
                        <textarea class="slide-desc-textarea" id="slide-desc-${slide.id}" placeholder="Type analytical observations, findings, and storytelling annotations here...">${slide.description}</textarea>
                    </div>
                    <div class="slide-footer-actions">
                        <button class="btn btn-secondary btn-sm" onclick="deleteSlide('${slide.id}')">
                            <i class="fa-solid fa-trash-can"></i> Remove Slide
                        </button>
                    </div>
                </div>
            `;
            viewportEl.appendChild(slideEl);
        });
    }
}

// Bind to window to allow onclick triggers inside dynamic elements
window.deleteSlide = deleteSlide;

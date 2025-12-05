let humanData = [];
let aiData = [];
let reconciliationData = [];
let networkData = null;
let currentSort = { column: 'image_num', direction: 'asc' };
let accuracySort = { column: 'name_f1', direction: 'asc' }; // Default: show lowest F1 first
let filteredAccuracyData = [];

// Chart.js instances (for cleanup on re-render)
let countyChart = null;
let crownChart = null;
let networkGraph = null;

// Individuals table data and sort state
let individualsData = [];
let individualsSort = { column: 'total_cases', direction: 'desc' };

document.addEventListener('DOMContentLoaded', () => {
    fetchData();
});

function showPage(pageId) {
    document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));
    
    document.getElementById(pageId + '-page').classList.add('active');
    
    // Find button with matching onclick
    const btns = document.querySelectorAll('.nav-btn');
    for (let btn of btns) {
        if (btn.getAttribute('onclick').includes(pageId)) {
            btn.classList.add('active');
        }
    }
    
    // Load dynamic stats for presentation page
    if (pageId === 'presentation' && reconciliationData.length > 0) {
        updatePresentationStats();
    }
}

/**
 * Navigate between presentation slides
 */
function showSlide(slideNum) {
    // Hide all slides
    document.querySelectorAll('.slide').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.slide-nav-btn').forEach(el => el.classList.remove('active'));
    
    // Show target slide
    const targetSlide = document.getElementById('slide-' + slideNum);
    if (targetSlide) {
        targetSlide.classList.add('active');
    }
    
    // Update nav button
    const navBtns = document.querySelectorAll('.slide-nav-btn');
    if (navBtns[slideNum - 1]) {
        navBtns[slideNum - 1].classList.add('active');
    }
}

/**
 * Update presentation stats with live data
 */
function updatePresentationStats() {
    if (!reconciliationData || reconciliationData.length === 0) return;
    
    // Calculate aggregated metrics
    let countyMatches = 0;
    let pleaMatches = 0;
    let totalPrecision = 0;
    let totalRecall = 0;
    let totalF1 = 0;
    let splitCount = 0;
    let highConfCount = 0;
    
    reconciliationData.forEach(item => {
        const metrics = item.accuracy_metrics_v1 || {};
        if (metrics.county_match) countyMatches++;
        if (metrics.plea_match) pleaMatches++;
        totalPrecision += metrics.name_precision || 0;
        totalRecall += metrics.name_recall || 0;
        totalF1 += metrics.name_f1 || 0;
        
        if (item.reconciled_ai_data && item.reconciled_ai_data.is_split_merge) {
            splitCount++;
        }
        
        // Check high confidence (avg score >= 80)
        const scoreData = item.reconciled_ai_data?.score;
        if (scoreData) {
            const avgScore = getAverageScore(scoreData);
            if (avgScore >= 80) highConfCount++;
        }
    });
    
    const total = reconciliationData.length;
    
    // Update DOM elements if they exist
    const updateEl = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };
    
    updateEl('pres-county-match', (countyMatches / total * 100).toFixed(1) + '%');
    updateEl('pres-plea-match', (pleaMatches / total * 100).toFixed(1) + '%');
    updateEl('pres-precision', (totalPrecision / total * 100).toFixed(1) + '%');
    updateEl('pres-recall', (totalRecall / total * 100).toFixed(1) + '%');
    updateEl('pres-f1', (totalF1 / total * 100).toFixed(1) + '%');
    updateEl('pres-total-pairs', total.toString());
    updateEl('pres-split-cases', splitCount.toString());
    updateEl('pres-high-conf', highConfCount.toString());
    
    // Update progress bars
    const updateBar = (parentId, percentage) => {
        const el = document.getElementById(parentId);
        if (el) {
            const bar = el.parentElement.querySelector('.bar-fill');
            if (bar) bar.style.width = percentage + '%';
        }
    };
}

async function fetchData() {
    try {
        const [humanRes, aiRes, reconciliationRes, networkRes] = await Promise.all([
            fetch('/datasets/KB_Table_Parsed.json'),
            fetch('/datasets/standardized_ai_data.json'),
            fetch('/datasets/master_reconciliation.json'),
            fetch('/datasets/network_stats.json')
        ]);

        humanData = await humanRes.json();
        aiData = await aiRes.json();
        reconciliationData = await reconciliationRes.json();
        networkData = await networkRes.json();

        console.log(`Loaded ${humanData.length} Human records, ${aiData.length} AI records, ${reconciliationData.length} Reconciliation pairs.`);
        console.log(`Loaded network data: ${networkData.summary.total_individuals} individuals, ${networkData.summary.total_counties} counties`);

        renderTable('human', humanData);
        renderTable('ai', aiData);
        renderStats();
        renderReconciliation(reconciliationData);
        renderAccuracy(reconciliationData);
        renderNetwork(networkData);

    } catch (error) {
        console.error("Error loading data:", error);
        alert("Failed to load datasets. Check console for details.");
    }
}

function renderTable(type, data) {
    const tbody = document.getElementById(`${type}-tbody`);
    const countSpan = document.getElementById(`${type}-count`);
    
    tbody.innerHTML = '';
    countSpan.textContent = `${data.length} Cases`;

    // Limit rendering for performance if needed, but <2000 rows is usually okay for modern browsers
    // If slow, we can implement virtualization or pagination. For now, render all.
    
    const fragment = document.createDocumentFragment();

    data.forEach(item => {
        const tr = document.createElement('tr');
        
        // Content HTML generation
        let contentHtml = '';
        
        // Plaintiffs
        if (item.plaintiffs && item.plaintiffs.length) {
            contentHtml += `<div class="content-row"><strong>P:</strong> ${item.plaintiffs.map(p => `<span class="tag tag-plaintiff">${p}</span>`).join('')}</div>`;
        }
        
        // Defendants
        if (item.defendants && item.defendants.length) {
             contentHtml += `<div class="content-row"><strong>D:</strong> ${item.defendants.map(d => `<span class="tag tag-defendant">${d}</span>`).join('')}</div>`;
        }

        // County (handles both string and array for .county/.places)
        if (item.county && typeof item.county === 'string') {
            contentHtml += `<div class="content-row"><strong>County:</strong> <span class="tag tag-place">${item.county}</span></div>`;
        } else if (item.county && Array.isArray(item.county)) {
            contentHtml += `<div class="content-row"><strong>County:</strong> ${item.county.map(p => `<span class="tag tag-place">${p}</span>`).join('')}</div>`;
        }
        
        // Plea
        if (item.plea && typeof item.plea === 'string') {
            contentHtml += `<div class="content-row"><strong>Plea:</strong> <span class="tag tag-place">${item.plea}</span></div>`;
        } else if (item.plea && Array.isArray(item.plea)) {
            contentHtml += `<div class="content-row"><strong>Plea:</strong> ${item.plea.map(p => `<span class="tag tag-place">${p}</span>`).join('')}</div>`;
        }
        
        // Full Text fallback if structured data is empty
        if (!contentHtml && item.full_text) {
            contentHtml = `<div class="content-cell">${item.full_text.substring(0, 100)}...</div>`;
        }

        tr.innerHTML = `
            <td>${item.image_num || 'N/A'} </td>
            <td>${item.human_case_id || item.ai_caseid}</td>
            <td class="content-cell">${contentHtml}</td>
        `;
        fragment.appendChild(tr);
    });

    tbody.appendChild(fragment);
}

function filterData(type) {
    const query = document.getElementById(`${type}-filter-input`).value.toLowerCase();
    const imgQuery = document.getElementById(`${type}-image-filter`).value.trim();
    const sourceData = type === 'human' ? humanData : aiData;
    
    const filtered = sourceData.filter(item => {
        // 1. Filter by Image Number (Exact match logic)
        if (imgQuery) {
            const itemImg = String(item.image_num || '');
            // Check for exact match if the query looks like a complete number
            // or starts with match if user is typing (optional choice, but user asked for "Image ID" match)
            // Given the complaint "6 matches 16, 26", the user wants EXACT match.
            // But strict equality is annoying while typing. 
            // Let's try strict equality IF the query is a valid integer, OR robust startswith?
            
            // The user specifically said "image matched with image Id". 
            // "6" matching "16" is bad. "6" matching "6" is good.
            
            // Implementation: Exact match if parseable as integer
            // But wait, 'image_num' is an integer in the JSON.
            if (String(item.image_num) !== imgQuery) {
                return false;
            }
        }

        // 2. Filter by General Text (ID, Image Number, Full Text)
        if (!query) return true; // No text query, passed image filter -> include

        const idMatch = item.id.toLowerCase().includes(query);
        const imgMatch = String(item.image_num || '').includes(query);
        const textMatch = (item.full_text || '').toLowerCase().includes(query);
        
        return idMatch || imgMatch || textMatch;
    });
    
    renderTable(type, filtered);
}

function renderStats() {
    const statsBody = document.getElementById('stats-tbody');
    const statsMap = new Map();

    // Aggregate Human Data
    humanData.forEach(item => {
        const img = item.image_num || -1;
        if (!statsMap.has(img)) statsMap.set(img, { img: img, human: 0, ai: 0 });
        statsMap.get(img).human++;
    });

    // Aggregate AI Data
    aiData.forEach(item => {
        const img = item.image_num || -1;
        if (!statsMap.has(img)) statsMap.set(img, { img: img, human: 0, ai: 0 });
        statsMap.get(img).ai++;
    });

    let statsArray = Array.from(statsMap.values());
    
    // Sort by Image Number by default
    statsArray.sort((a, b) => a.img - b.img);

    window.statsData = statsArray; // Store for sorting
    renderStatsTable(statsArray);
}

function renderStatsTable(data) {
    const tbody = document.getElementById('stats-tbody');
    tbody.innerHTML = '';
    
    data.forEach(row => {
        const tr = document.createElement('tr');
        const diff = row.ai - row.human;
        const diffColor = diff === 0 ? 'green' : (Math.abs(diff) > 2 ? 'red' : 'orange');
        
        tr.innerHTML = `
            <td>${row.img}</td>
            <td>${row.human}</td>
            <td>${row.ai}</td>
            <td style="color:${diffColor}; font-weight:bold;">${diff > 0 ? '+' + diff : diff}</td>
        `;
        tbody.appendChild(tr);
    });
}

function sortStats(column) {
    const dir = (currentSort.column === column && currentSort.direction === 'asc') ? 'desc' : 'asc';
    currentSort = { column, direction: dir };

    const data = window.statsData;
    
    data.sort((a, b) => {
        let valA, valB;
        
        if (column === 'image_num') { valA = a.img; valB = b.img; }
        if (column === 'human_count') { valA = a.human; valB = b.human; }
        if (column === 'ai_count') { valA = a.ai; valB = b.ai; }
        if (column === 'diff') { valA = a.ai - a.human; valB = b.ai - b.human; }
        
        return dir === 'asc' ? valA - valB : valB - valA;
    });

    renderStatsTable(data);
}

// =========================================
// Reconciliation Dashboard Functions
// =========================================

/**
 * Calculate average score from score object
 * Score can be a single number or an object like { "1123": 77.1, "389": 80.3 }
 */
function getAverageScore(scoreData) {
    if (typeof scoreData === 'number') {
        return scoreData;
    }
    if (typeof scoreData === 'object' && scoreData !== null) {
        const values = Object.values(scoreData);
        if (values.length === 0) return 0;
        return values.reduce((sum, v) => sum + v, 0) / values.length;
    }
    return 0;
}

/**
 * Get confidence level from score
 */
function getConfidenceLevel(score) {
    if (score >= 80) return 'high';
    if (score >= 50) return 'medium';
    return 'low';
}

/**
 * Render summary statistics for reconciliation data
 */
function renderReconStats(data) {
    const totalPairs = data.length;
    const splitCount = data.filter(d => d.reconciled_ai_data?.is_split_merge).length;
    
    // Calculate average score
    let totalScore = 0;
    let scoreCount = 0;
    data.forEach(d => {
        if (d.reconciled_ai_data?.score) {
            totalScore += getAverageScore(d.reconciled_ai_data.score);
            scoreCount++;
        }
    });
    const avgScore = scoreCount > 0 ? (totalScore / scoreCount).toFixed(1) : 'N/A';
    
    // High confidence count (>80%)
    const highConfidence = data.filter(d => {
        const score = getAverageScore(d.reconciled_ai_data?.score || 0);
        return score >= 70;
    }).length;
    
    document.getElementById('total-pairs').textContent = totalPairs;
    document.getElementById('split-count').textContent = splitCount;
    document.getElementById('avg-score').textContent = avgScore + '%';
    document.getElementById('high-confidence').textContent = highConfidence;
}

/**
 * Filter and sort reconciliation data based on UI controls
 */
function filterReconciliation() {
    const statusFilter = document.getElementById('status-filter').value;
    const sortOption = document.getElementById('recon-sort').value;
    const imageFilter = document.getElementById('recon-image-filter').value.trim();
    const caseIdFilter = document.getElementById('recon-caseid-filter').value.trim().toLowerCase();
    
    let filtered = reconciliationData.filter(item => {
        // Status filter
        if (statusFilter === 'split' && !item.reconciled_ai_data?.is_split_merge) return false;
        if (statusFilter === 'single' && item.reconciled_ai_data?.is_split_merge) return false;
        
        // Image number filter (exact match, using image_num)
        if (imageFilter) {
            const humanImgNum = String(item.human_data?.image_num || '');
            const aiImgNum = String(item.reconciled_ai_data?.image_num || '');
            if (humanImgNum !== imageFilter && aiImgNum !== imageFilter) return false;
        }
        
        // Case ID filter (search in human case ID and AI case IDs)
        if (caseIdFilter) {
            const humanId = String(item.human_CaseId || '').toLowerCase();
            const reconId = String(item.reconciled_ai_data?.reconciled_id || '').toLowerCase();
            const constituentIds = (item.reconciled_ai_data?.constituent_ai_cases || [])
                .map(id => String(id).toLowerCase());
            
            const matchesHuman = humanId.includes(caseIdFilter);
            const matchesRecon = reconId.includes(caseIdFilter);
            const matchesConstituent = constituentIds.some(id => id.includes(caseIdFilter));
            
            if (!matchesHuman && !matchesRecon && !matchesConstituent) return false;
        }
        
        return true;
    });
    
    // Sort the filtered data
    filtered.sort((a, b) => {
        switch (sortOption) {
            case 'score-desc':
                return getAverageScore(b.reconciled_ai_data?.score || 0) - getAverageScore(a.reconciled_ai_data?.score || 0);
            case 'score-asc':
                return getAverageScore(a.reconciled_ai_data?.score || 0) - getAverageScore(b.reconciled_ai_data?.score || 0);
            case 'f1-asc':
                return (a.accuracy_metrics_v1?.name_f1 || 0) - (b.accuracy_metrics_v1?.name_f1 || 0);
            case 'f1-desc':
                return (b.accuracy_metrics_v1?.name_f1 || 0) - (a.accuracy_metrics_v1?.name_f1 || 0);
            case 'image-asc':
                return (a.human_data?.image_num || 0) - (b.human_data?.image_num || 0);
            case 'image-desc':
                return (b.human_data?.image_num || 0) - (a.human_data?.image_num || 0);
            case 'human-id-asc':
                return (a.human_CaseId || 0) - (b.human_CaseId || 0);
            case 'human-id-desc':
                return (b.human_CaseId || 0) - (a.human_CaseId || 0);
            default:
                return 0;
        }
    });
    
    // Update filtered count display
    const countDisplay = document.getElementById('filtered-count');
    if (filtered.length === reconciliationData.length) {
        countDisplay.textContent = `Showing all ${filtered.length}`;
    } else {
        countDisplay.textContent = `Showing ${filtered.length} of ${reconciliationData.length}`;
    }
    
    renderReconciliationCards(filtered);
}

/**
 * Main render function for reconciliation page
 */
function renderReconciliation(data) {
    renderReconStats(data);
    renderReconciliationCards(data);
    
    // Update filtered count
    document.getElementById('filtered-count').textContent = `Showing all ${data.length}`;
}

/**
 * Render match cards for reconciliation data
 */
function renderReconciliationCards(data) {
    const container = document.getElementById('reconciliation-cards');
    container.innerHTML = '';
    
    if (data.length === 0) {
        container.innerHTML = '<div class="no-results">No matches found for the current filters.</div>';
        return;
    }
    
    const fragment = document.createDocumentFragment();
    
    data.forEach(item => {
        const card = createMatchCard(item);
        fragment.appendChild(card);
    });
    
    container.appendChild(fragment);
}

/**
 * Create a single match card DOM element
 */
function createMatchCard(item) {
    const humanData = item.human_data || {};
    const aiData = item.reconciled_ai_data || {};
    const metrics = item.accuracy_metrics_v1 || {};
    
    const isSplitMerge = aiData.is_split_merge || false;
    const score = getAverageScore(aiData.score || 0);
    const confidenceLevel = getConfidenceLevel(score);
    
    // Card container
    const card = document.createElement('div');
    card.className = `match-card ${confidenceLevel}-confidence ${isSplitMerge ? 'split-merge' : ''}`;
    
    // Card Header
    const header = document.createElement('div');
    header.className = 'card-header';
    
    const headerLeft = document.createElement('div');
    headerLeft.className = 'card-header-left';
    
    const scoreBadge = document.createElement('span');
    scoreBadge.className = `score-badge ${confidenceLevel}`;
    scoreBadge.textContent = score.toFixed(1) + '% - reconciliation score';
    
    const statusBadge = document.createElement('span');
    statusBadge.className = `status-badge ${isSplitMerge ? 'split' : 'single'}`;
    statusBadge.textContent = isSplitMerge ? '🔀 Split-Merge' : '✓ Single Match';
    
    headerLeft.appendChild(scoreBadge);
    headerLeft.appendChild(statusBadge);
    
    const headerRight = document.createElement('div');
    headerRight.className = 'card-header-right';
    headerRight.textContent = `Image #${humanData.image_num || 'N/A'}`;
    
    header.appendChild(headerLeft);
    header.appendChild(headerRight);
    
    // Card Body
    const body = document.createElement('div');
    body.className = 'card-body';
    
    // Human Column
    const humanCol = document.createElement('div');
    humanCol.className = 'card-column human-col';
    humanCol.innerHTML = createColumnContent('human', humanData, item.human_CaseId, aiData);
    
    // AI Column
    const aiCol = document.createElement('div');
    aiCol.className = 'card-column ai-col';
    aiCol.innerHTML = createColumnContent('ai', aiData, aiData.reconciled_id, humanData, isSplitMerge);
    
    body.appendChild(humanCol);
    body.appendChild(aiCol);
    
    // Accuracy Metrics Footer
    const footer = document.createElement('div');
    footer.className = 'card-footer accuracy-footer';
    footer.innerHTML = createAccuracyMetricsBar(metrics);
    
    card.appendChild(header);
    card.appendChild(body);
    card.appendChild(footer);
    
    return card;
}

/**
 * Create accuracy metrics bar for card footer
 */
function createAccuracyMetricsBar(metrics) {
    const countyMatch = metrics.county_match;
    const pleaMatch = metrics.plea_match;
    const precision = metrics.name_precision !== undefined ? (metrics.name_precision * 100).toFixed(0) : 'N/A';
    const recall = metrics.name_recall !== undefined ? (metrics.name_recall * 100).toFixed(0) : 'N/A';
    const f1 = metrics.name_f1 !== undefined ? (metrics.name_f1 * 100).toFixed(0) : 'N/A';
    
    // F1 color class
    const f1Value = metrics.name_f1 || 0;
    let f1Class = 'metric-low';
    if (f1Value >= 0.8) f1Class = 'metric-high';
    else if (f1Value >= 0.5) f1Class = 'metric-medium';
    
    return `
        <div class="accuracy-metrics-bar">
            <span class="accuracy-metric">
                <span class="accuracy-label">County:</span>
                <span class="metric-badge ${countyMatch ? 'metric-true' : 'metric-false'}">${countyMatch ? '✓' : '✗'}</span>
            </span>
            <span class="accuracy-metric">
                <span class="accuracy-label">Plea:</span>
                <span class="metric-badge ${pleaMatch ? 'metric-true' : 'metric-false'}">${pleaMatch ? '✓' : '✗'}</span>
            </span>
            <span class="accuracy-metric">
                <span class="accuracy-label">Precision:</span>
                <span class="metric-value ${f1Class}">${precision}%</span>
            </span>
            <span class="accuracy-metric">
                <span class="accuracy-label">Recall:</span>
                <span class="metric-value ${f1Class}">${recall}%</span>
            </span>
            <span class="accuracy-metric">
                <span class="accuracy-label">F1:</span>
                <span class="metric-value ${f1Class}">${f1}%</span>
            </span>
        </div>
    `;
}

/**
 * Create the inner content of a column
 */
function createColumnContent(type, data, caseId, compareData, isSplitMerge = false) {
    const isHuman = type === 'human';
    const icon = isHuman ? '📜' : '🤖';
    const label = isHuman ? 'GROUND TRUTH' : 'AI PREDICTION';
    const titleClass = isHuman ? 'human' : 'ai';
    
    let html = `
        <div class="column-title ${titleClass}">
            ${icon} ${label} <span class="case-id">#${caseId || 'N/A'}</span>
        </div>
    `;
    
    // Image Number (using image_num)
    html += `<div class="data-row">
        <span class="label">Image:</span>
        <span class="value">${data.image_num || 'N/A'}</span>
    </div>`;
    
    // County - with match highlighting
    const countyMatch = compareData && data.county && compareData.county && 
        data.county.toLowerCase() === compareData.county.toLowerCase();
    html += `<div class="data-row">
        <span class="label">County:</span>
        <span class="value ${countyMatch ? 'match' : ''}">${data.county || 'N/A'} ${countyMatch ? '✓' : ''}</span>
    </div>`;
    
    // Plea - with match highlighting
    const pleaMatch = compareData && data.plea && compareData.plea && 
        data.plea.toLowerCase() === compareData.plea.toLowerCase();
    html += `<div class="data-row">
        <span class="label">Plea:</span>
        <span class="value ${pleaMatch ? 'match' : ''}">${data.plea || 'N/A'} ${pleaMatch ? '✓' : ''}</span>
    </div>`;
    
    // Plaintiffs - check for split-merge per-case breakdown
    if (!isHuman && isSplitMerge && data.plaintiffs_by_case) {
        // Render plaintiffs per constituent case with different styling
        html += renderSplitMergeEntities('P', data.plaintiffs_by_case, data.constituent_ai_cases, 'plaintiff');
    } else if (data.plaintiffs && data.plaintiffs.length > 0) {
        const plaintiffTags = data.plaintiffs.map(p => `<span class="tag tag-plaintiff">${p}</span>`).join('');
        html += `<div class="data-row">
            <span class="label">P:</span>
            <span class="value">${plaintiffTags}</span>
        </div>`;
    }
    
    // Defendants - check for split-merge per-case breakdown
    if (!isHuman && isSplitMerge && data.defendants_by_case) {
        // Render defendants per constituent case with different styling
        html += renderSplitMergeEntities('D', data.defendants_by_case, data.constituent_ai_cases, 'defendant');
    } else if (data.defendants && data.defendants.length > 0) {
        const defendantTags = data.defendants.map(d => `<span class="tag tag-defendant">${d}</span>`).join('');
        html += `<div class="data-row">
            <span class="label">D:</span>
            <span class="value">${defendantTags}</span>
        </div>`;
    }
    
    // For AI column with split-merge, show constituent cases info
    if (!isHuman && isSplitMerge && data.constituent_ai_cases) {
        const constituents = data.constituent_ai_cases;
        const scores = data.score || {};
        
        let constituentHtml = '<div class="constituent-info"><strong>Merged from:</strong> ';
        constituents.forEach(caseId => {
            const caseScore = scores[caseId] ? scores[caseId].toFixed(1) : 'N/A';
            constituentHtml += `<span class="constituent-case">AI #${caseId} <span class="constituent-score">(${caseScore}%)</span></span>`;
        });
        constituentHtml += '</div>';
        html += constituentHtml;
    }
    
    return html;
}

/**
 * Render split-merge entities with per-case distinction
 * @param {string} label - 'P' for plaintiffs, 'D' for defendants
 * @param {object} entitiesByCase - { "caseId1": [...], "caseId2": [...] }
 * @param {array} constituentCases - [caseId1, caseId2] in order
 * @param {string} entityType - 'plaintiff' or 'defendant' for CSS class
 */
function renderSplitMergeEntities(label, entitiesByCase, constituentCases, entityType) {
    let html = `<div class="data-row"><span class="label">${label}:</span><span class="value">`;
    
    // Iterate through constituent cases in order
    constituentCases.forEach((caseId, idx) => {
        const entities = entitiesByCase[String(caseId)] || [];
        if (entities.length === 0) return;
        
        // Alternate styling: first case = normal, second case = alt
        const altClass = idx === 0 ? '' : '-alt';
        
        entities.forEach(entity => {
            html += `<span class="tag tag-${entityType}${altClass}">${entity}</span>`;
        });
        
        // Add visual separator between cases (except after last)
        if (idx < constituentCases.length - 1 && entities.length > 0) {
            html += `<span class="case-separator">|</span>`;
        }
    });
    
    html += '</span></div>';
    return html;
}


// =========================================
// Accuracy Dashboard Functions (Page 4)
// =========================================

/**
 * Main render function for accuracy page
 */
function renderAccuracy(data) {
    renderAccuracyStats(data);
    filteredAccuracyData = [...data]; // Store for sorting
    sortAccuracyData(); // Apply default sort (lowest F1 first)
    renderAccuracyTable(filteredAccuracyData);
    
    // Update filtered count
    document.getElementById('accuracy-filtered-count').textContent = `Showing all ${data.length}`;
}

/**
 * Render accuracy summary statistics
 */
function renderAccuracyStats(data) {
    const total = data.length;
    if (total === 0) return;
    
    // County match rate
    const countyMatches = data.filter(d => d.accuracy_metrics_v1?.county_match).length;
    const countyRate = ((countyMatches / total) * 100).toFixed(1);
    
    // Plea match rate
    const pleaMatches = data.filter(d => d.accuracy_metrics_v1?.plea_match).length;
    const pleaRate = ((pleaMatches / total) * 100).toFixed(1);
    
    // Average precision, recall, F1
    let totalPrecision = 0, totalRecall = 0, totalF1 = 0;
    let validCount = 0;
    
    data.forEach(d => {
        const metrics = d.accuracy_metrics_v1;
        if (metrics) {
            totalPrecision += metrics.name_precision || 0;
            totalRecall += metrics.name_recall || 0;
            totalF1 += metrics.name_f1 || 0;
            validCount++;
        }
    });
    
    const avgPrecision = validCount > 0 ? ((totalPrecision / validCount) * 100).toFixed(1) : 'N/A';
    const avgRecall = validCount > 0 ? ((totalRecall / validCount) * 100).toFixed(1) : 'N/A';
    const avgF1 = validCount > 0 ? ((totalF1 / validCount) * 100).toFixed(1) : 'N/A';
    
    document.getElementById('county-accuracy').textContent = countyRate + '%';
    document.getElementById('plea-accuracy').textContent = pleaRate + '%';
    document.getElementById('avg-precision').textContent = avgPrecision + '%';
    document.getElementById('avg-recall').textContent = avgRecall + '%';
    document.getElementById('avg-f1').textContent = avgF1 + '%';
}

/**
 * Render accuracy table rows
 */
function renderAccuracyTable(data) {
    const tbody = document.getElementById('accuracy-tbody');
    tbody.innerHTML = '';
    
    if (data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:20px; color:#7f8c8d;">No data matching filters</td></tr>';
        return;
    }
    
    const fragment = document.createDocumentFragment();
    
    data.forEach(item => {
        const tr = document.createElement('tr');
        const metrics = item.accuracy_metrics_v1 || {};
        const aiData = item.reconciled_ai_data || {};
        const humanData = item.human_data || {};
        
        const isSplitMerge = aiData.is_split_merge || false;
        const avgScore = getAverageScore(aiData.score || 0);
        
        // Get AI case ID(s)
        let aiIdDisplay;
        if (isSplitMerge && aiData.constituent_ai_cases) {
            aiIdDisplay = aiData.constituent_ai_cases.join(', ');
        } else {
            aiIdDisplay = aiData.reconciled_id || 'N/A';
        }
        
        // Format metrics
        const countyMatch = metrics.county_match;
        const pleaMatch = metrics.plea_match;
        const precision = (metrics.name_precision !== undefined) ? (metrics.name_precision * 100).toFixed(1) : 'N/A';
        const recall = (metrics.name_recall !== undefined) ? (metrics.name_recall * 100).toFixed(1) : 'N/A';
        const f1 = (metrics.name_f1 !== undefined) ? (metrics.name_f1 * 100).toFixed(1) : 'N/A';
        
        // Color coding for F1
        const f1Value = metrics.name_f1 || 0;
        let f1Class = 'metric-low';
        if (f1Value >= 0.8) f1Class = 'metric-high';
        else if (f1Value >= 0.5) f1Class = 'metric-medium';
        
        tr.innerHTML = `
            <td>${item.human_CaseId || 'N/A'}</td>
            <td>${aiIdDisplay}</td>
            <td>${humanData.image_num || 'N/A'}</td>
            <td><span class="status-badge ${isSplitMerge ? 'split' : 'single'}">${isSplitMerge ? 'Split' : 'Single'}</span></td>
            <td><span class="metric-badge ${countyMatch ? 'metric-true' : 'metric-false'}">${countyMatch ? '✓' : '✗'}</span></td>
            <td><span class="metric-badge ${pleaMatch ? 'metric-true' : 'metric-false'}">${pleaMatch ? '✓' : '✗'}</span></td>
            <td><span class="metric-value ${f1Class}">${precision}%</span></td>
            <td><span class="metric-value ${f1Class}">${recall}%</span></td>
            <td><span class="metric-value ${f1Class}">${f1}%</span></td>
            <td>${avgScore.toFixed(1)}%</td>
        `;
        
        fragment.appendChild(tr);
    });
    
    tbody.appendChild(fragment);
}

/**
 * Filter accuracy data based on UI controls
 */
function filterAccuracy() {
    const statusFilter = document.getElementById('accuracy-status-filter').value;
    const imageFilter = document.getElementById('accuracy-image-filter').value.trim();
    const caseIdFilter = document.getElementById('accuracy-caseid-filter').value.trim().toLowerCase();
    
    filteredAccuracyData = reconciliationData.filter(item => {
        // Status filter
        if (statusFilter === 'split' && !item.reconciled_ai_data?.is_split_merge) return false;
        if (statusFilter === 'single' && item.reconciled_ai_data?.is_split_merge) return false;
        
        // Image number filter (exact match)
        if (imageFilter) {
            const humanImgNum = String(item.human_data?.image_num || '');
            if (humanImgNum !== imageFilter) return false;
        }
        
        // Case ID filter
        if (caseIdFilter) {
            const humanId = String(item.human_CaseId || '').toLowerCase();
            const reconId = String(item.reconciled_ai_data?.reconciled_id || '').toLowerCase();
            const constituentIds = (item.reconciled_ai_data?.constituent_ai_cases || [])
                .map(id => String(id).toLowerCase());
            
            const matchesHuman = humanId.includes(caseIdFilter);
            const matchesRecon = reconId.includes(caseIdFilter);
            const matchesConstituent = constituentIds.some(id => id.includes(caseIdFilter));
            
            if (!matchesHuman && !matchesRecon && !matchesConstituent) return false;
        }
        
        return true;
    });
    
    // Re-apply current sort
    sortAccuracyData();
    
    // Update filtered count display
    const countDisplay = document.getElementById('accuracy-filtered-count');
    if (filteredAccuracyData.length === reconciliationData.length) {
        countDisplay.textContent = `Showing all ${filteredAccuracyData.length}`;
    } else {
        countDisplay.textContent = `Showing ${filteredAccuracyData.length} of ${reconciliationData.length}`;
    }
    
    renderAccuracyTable(filteredAccuracyData);
}

/**
 * Sort accuracy data by column
 */
function sortAccuracy(column) {
    // Toggle direction if same column clicked
    if (accuracySort.column === column) {
        accuracySort.direction = accuracySort.direction === 'asc' ? 'desc' : 'asc';
    } else {
        accuracySort.column = column;
        accuracySort.direction = 'asc';
    }
    
    sortAccuracyData();
    renderAccuracyTable(filteredAccuracyData);
}

/**
 * Apply current sort to accuracy data
 */
function sortAccuracyData() {
    const col = accuracySort.column;
    const dir = accuracySort.direction;
    
    filteredAccuracyData.sort((a, b) => {
        let valA, valB;
        
        switch (col) {
            case 'human_case_id':
                valA = a.human_CaseId || 0;
                valB = b.human_CaseId || 0;
                break;
            case 'ai_case_id':
                valA = a.reconciled_ai_data?.reconciled_id || 0;
                valB = b.reconciled_ai_data?.reconciled_id || 0;
                break;
            case 'image_num':
                valA = a.human_data?.image_num || 0;
                valB = b.human_data?.image_num || 0;
                break;
            case 'status':
                valA = a.reconciled_ai_data?.is_split_merge ? 1 : 0;
                valB = b.reconciled_ai_data?.is_split_merge ? 1 : 0;
                break;
            case 'county_match':
                valA = a.accuracy_metrics_v1?.county_match ? 1 : 0;
                valB = b.accuracy_metrics_v1?.county_match ? 1 : 0;
                break;
            case 'plea_match':
                valA = a.accuracy_metrics_v1?.plea_match ? 1 : 0;
                valB = b.accuracy_metrics_v1?.plea_match ? 1 : 0;
                break;
            case 'name_precision':
                valA = a.accuracy_metrics_v1?.name_precision || 0;
                valB = b.accuracy_metrics_v1?.name_precision || 0;
                break;
            case 'name_recall':
                valA = a.accuracy_metrics_v1?.name_recall || 0;
                valB = b.accuracy_metrics_v1?.name_recall || 0;
                break;
            case 'name_f1':
                valA = a.accuracy_metrics_v1?.name_f1 || 0;
                valB = b.accuracy_metrics_v1?.name_f1 || 0;
                break;
            case 'score':
                valA = getAverageScore(a.reconciled_ai_data?.score || 0);
                valB = getAverageScore(b.reconciled_ai_data?.score || 0);
                break;
            default:
                valA = 0;
                valB = 0;
        }
        
        if (dir === 'asc') {
            return valA - valB;
        } else {
            return valB - valA;
        }
    });
}


// =========================================
// Network Analysis Dashboard (Page 5)
// =========================================

/**
 * Main render function for network analysis page
 */
function renderNetwork(data) {
    if (!data) return;
    
    renderNetworkStats(data.summary);
    renderCountyChart(data.counties);
    renderCrownChart(data.summary);
    renderNetworkGraph(data.litigation_edges, data.individuals);
    
    // Store individuals data for sorting
    individualsData = data.individuals.filter(i => i.full_name !== 'Rex (The Crown)');
    sortIndividualsData();
    renderIndividualsTable(individualsData);
}

/**
 * Render network summary statistics
 */
function renderNetworkStats(summary) {
    document.getElementById('total-individuals').textContent = summary.total_individuals.toLocaleString();
    document.getElementById('total-counties').textContent = summary.total_counties;
    document.getElementById('total-net-cases').textContent = summary.total_cases.toLocaleString();
    document.getElementById('crown-cases').textContent = summary.crown_cases.toLocaleString();
    document.getElementById('total-edges').textContent = summary.total_litigation_edges.toLocaleString();
}

/**
 * Render cases by county bar chart
 */
function renderCountyChart(counties) {
    const ctx = document.getElementById('county-chart').getContext('2d');
    
    // Destroy existing chart if present
    if (countyChart) countyChart.destroy();
    
    // Take top 15 counties
    const top15 = counties.slice(0, 15);
    
    countyChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: top15.map(c => c.county || 'Unknown'),
            datasets: [{
                label: 'Cases',
                data: top15.map(c => c.case_count),
                backgroundColor: 'rgba(52, 152, 219, 0.7)',
                borderColor: 'rgba(52, 152, 219, 1)',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        afterLabel: function(context) {
                            const county = top15[context.dataIndex];
                            return `Plaintiffs: ${county.unique_plaintiffs}, Defendants: ${county.unique_defendants}`;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    title: { display: true, text: 'Number of Cases' }
                },
                x: {
                    title: { display: true, text: 'County' }
                }
            }
        }
    });
}

/**
 * Render Crown vs Private cases doughnut chart
 */
function renderCrownChart(summary) {
    const ctx = document.getElementById('crown-chart').getContext('2d');
    
    if (crownChart) crownChart.destroy();
    
    const crownCases = summary.crown_cases;
    const privateCases = summary.total_cases - crownCases;
    
    crownChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Crown (Rex)', 'Private Litigation'],
            datasets: [{
                data: [crownCases, privateCases],
                backgroundColor: [
                    'rgba(231, 76, 60, 0.8)',
                    'rgba(46, 204, 113, 0.8)'
                ],
                borderColor: [
                    'rgba(231, 76, 60, 1)',
                    'rgba(46, 204, 113, 1)'
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom'
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const value = context.raw;
                            const total = summary.total_cases;
                            const pct = ((value / total) * 100).toFixed(1);
                            return `${context.label}: ${value} (${pct}%)`;
                        }
                    }
                }
            }
        }
    });
}

// Removed: renderLitigantsChart and renderDefendantsChart
// These charts are replaced by sortable columns in the Most Active Individuals table

/**
 * Render interactive network graph using vis.js
 */
function renderNetworkGraph(edges, individuals) {
    const container = document.getElementById('network-graph');
    
    // Create a map of individual total cases for node sizing
    const individualMap = new Map();
    individuals.forEach(ind => {
        individualMap.set(ind.full_name, ind.total_cases);
    });
    
    // Filter edges: exclude Crown and take top relationships
    const filteredEdges = edges
        .filter(e => e.plaintiff !== 'Rex (The Crown)')
        .slice(0, 50); // Top 50 non-Crown edges
    
    // Build unique nodes from edges
    const nodeSet = new Set();
    filteredEdges.forEach(e => {
        nodeSet.add(e.plaintiff);
        nodeSet.add(e.defendant);
    });
    
    // Create nodes array for vis.js
    const nodes = Array.from(nodeSet).map(name => {
        const cases = individualMap.get(name) || 1;
        return {
            id: name,
            label: name,
            value: cases, // For scaling
            title: `${name}\nTotal Cases: ${cases}`, // Tooltip
            color: {
                background: individualMap.get(name) > 5 ? 'rgba(231, 76, 60, 0.8)' : 'rgba(52, 152, 219, 0.8)',
                border: individualMap.get(name) > 5 ? 'rgba(192, 57, 43, 1)' : 'rgba(41, 128, 185, 1)'
            }
        };
    });
    
    // Create edges array for vis.js
    const visEdges = filteredEdges.map(e => ({
        from: e.plaintiff,
        to: e.defendant,
        value: e.case_count, // For edge width scaling
        title: `${e.plaintiff} → ${e.defendant}\n${e.case_count} case(s)`,
        arrows: 'to',
        color: { color: 'rgba(149, 165, 166, 0.6)' }
    }));
    
    // Vis.js configuration
    const data = {
        nodes: new vis.DataSet(nodes),
        edges: new vis.DataSet(visEdges)
    };
    
    const options = {
        nodes: {
            shape: 'dot',
            scaling: {
                min: 10,
                max: 40,
                label: { enabled: true, min: 10, max: 20 }
            },
            font: { size: 12, color: '#2c3e50' }
        },
        edges: {
            scaling: {
                min: 1,
                max: 8
            },
            smooth: { type: 'continuous' }
        },
        physics: {
            stabilization: { iterations: 100 },
            barnesHut: {
                gravitationalConstant: -3000,
                springLength: 150,
                springConstant: 0.02
            }
        },
        interaction: {
            hover: true,
            tooltipDelay: 100
        }
    };
    
    // Destroy existing graph if present
    if (networkGraph) networkGraph.destroy();
    
    networkGraph = new vis.Network(container, data, options);
}

/**
 * Render top individuals table (top 30, excluding Crown)
 */
function renderIndividualsTable(individuals) {
    const tbody = document.getElementById('individuals-tbody');
    tbody.innerHTML = '';
    
    // Take top 30 (Crown already filtered out)
    const filtered = individuals.slice(0, 30);
    
    const fragment = document.createDocumentFragment();
    
    filtered.forEach((ind, idx) => {
        const tr = document.createElement('tr');
        
        // Format counties (limit to 3 for display)
        const counties = ind.counties.filter(c => c).slice(0, 3);
        const countiesStr = counties.join(', ') + (ind.counties.length > 3 ? '...' : '');
        
        // Format occupations (limit to 3)
        const occupations = ind.occupations.slice(0, 3);
        const occupationsStr = occupations.join(', ') + (ind.occupations.length > 3 ? '...' : '') || '-';
        
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td><strong>${ind.full_name}</strong></td>
            <td>${ind.total_cases}</td>
            <td><span class="plaintiff-count">${ind.plaintiff_count}</span></td>
            <td><span class="defendant-count">${ind.defendant_count}</span></td>
            <td>${countiesStr}</td>
            <td>${occupationsStr}</td>
        `;
        
        fragment.appendChild(tr);
    });
    
    tbody.appendChild(fragment);
}

/**
 * Sort individuals table by column
 */
function sortIndividualsTable(column) {
    // Toggle direction if same column clicked
    if (individualsSort.column === column) {
        individualsSort.direction = individualsSort.direction === 'asc' ? 'desc' : 'asc';
    } else {
        individualsSort.column = column;
        // Default to descending for numeric columns, ascending for name
        individualsSort.direction = column === 'name' ? 'asc' : 'desc';
    }
    
    sortIndividualsData();
    renderIndividualsTable(individualsData);
}

/**
 * Apply current sort to individuals data
 */
function sortIndividualsData() {
    const col = individualsSort.column;
    const dir = individualsSort.direction;
    
    individualsData.sort((a, b) => {
        let valA, valB;
        
        switch (col) {
            case 'name':
                valA = a.full_name.toLowerCase();
                valB = b.full_name.toLowerCase();
                break;
            case 'total_cases':
                valA = a.total_cases;
                valB = b.total_cases;
                break;
            case 'plaintiff_count':
                valA = a.plaintiff_count;
                valB = b.plaintiff_count;
                break;
            case 'defendant_count':
                valA = a.defendant_count;
                valB = b.defendant_count;
                break;
            case 'rank':
            default:
                valA = a.total_cases;
                valB = b.total_cases;
        }
        
        // String comparison for name
        if (col === 'name') {
            if (dir === 'asc') {
                return valA.localeCompare(valB);
            } else {
                return valB.localeCompare(valA);
            }
        }
        
        // Numeric comparison
        if (dir === 'asc') {
            return valA - valB;
        } else {
            return valB - valA;
        }
    });
}


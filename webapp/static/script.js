let humanData = [];
let aiData = [];
let currentSort = { column: 'image_num', direction: 'asc' };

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
}

async function fetchData() {
    try {
        const [humanRes, aiRes] = await Promise.all([
            fetch('/datasets/standardized_human_data.json'),
            fetch('/datasets/standardized_ai_data.json')
        ]);

        humanData = await humanRes.json();
        aiData = await aiRes.json();

        console.log(`Loaded ${humanData.length} Human records and ${aiData.length} AI records.`);

        // Initial Sort by Image Num
        humanData.sort((a, b) => (a.image_num || 0) - (b.image_num || 0));
        aiData.sort((a, b) => (a.image_num || 0) - (b.image_num || 0));

        renderTable('human', humanData);
        renderTable('ai', aiData);
        renderStats();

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

        // Places
        if (item.places && item.places.length) {
            contentHtml += `<div class="content-row"><strong>Loc:</strong> ${item.places.map(p => `<span class="tag tag-place">${p}</span>`).join('')}</div>`;
        }
        
        // Full Text fallback if structured data is empty
        if (!contentHtml && item.full_text) {
            contentHtml = `<div class="content-cell">${item.full_text.substring(0, 100)}...</div>`;
        }

        tr.innerHTML = `
            <td>${item.image_num || 'N/A'} <br> <small class="text-muted">${item.original_image_id || ''}</small></td>
            <td>${item.id}</td>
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


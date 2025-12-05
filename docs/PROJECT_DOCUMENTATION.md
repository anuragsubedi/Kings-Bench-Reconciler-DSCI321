# King's Bench Plea Rolls (KB 27/799) - Reconciliation Pipeline

## Project Overview

**Objective:** Build a reconciliation pipeline to validate AI-transcribed historical legal documents (1461, 39 Henry VI) against human-curated ground truth data.

**Core Challenge - The "Split Case" Problem:**
- Physical parchment membranes were digitized using a vertical "sliding window" approach
- A single legal case often spans two consecutive digital images
- Human historians record it as ONE case; AI processes it as TWO separate records
- Solution: Design a matching algorithm that can assign **up to two AI records** to a single Ground Truth case

---

## Step 0: Project Comprehension & Dataset Understanding

### Dataset Structure
- **~250 high-resolution images** from the Court of King's Bench
- **Recto (face):** `IMG_0001.JPG` to `IMG_0125.JPG`
- **Dorse (back):** Remaining images

### Data Sources

| Source | File | Key Field | Notes |
|--------|------|-----------|-------|
| **AI HTR Output** | `AI_HTR_Output.json` | `source_image_directory` (e.g., "IMG_0038") | Contains structured plaintiff/defendant objects with firstName/lastName |
| **Human Ground Truth** | `KB_Table_Parsed.json` | `image_id` (e.g., "f 38", "d 153") | Scraped from AALT website; "f"=face, "d"=dorse |

### Critical Linkage Logic
- **The "Window" Rule:** A GT case from image `N` can only match AI cases from images `N-1`, `N`, or `N+1`
- **⚠️ Warning:** The AI's `"image"` field is often incorrect OCR; use `source_image_directory` instead

---

## Step 1: Data Preprocessing & Standardization

### Scripts
- **`parse_ai_json_file.py`**: Parses nested AI HTR JSON into standardized flat structure
- **`parse_kb_html_file.py`**: Scrapes HTML table into structured JSON

### Standardized Schema (Common Format)

```
Human GT:                          AI HTR:
{                                  {
  "human_case_id": 4,               "ai_caseid": 267,
  "image_num": 9,                   "image_num": 9,
  "county": "Herts",                "county": "Herts",
  "plaintiffs": [...],              "plaintiffs": [...],
  "defendants": [...],              "defendants": [...],
  "plea": "trespass"                "plea": "trespass",
}                                   "full_text": "..."
                                  }
```

### Key Transformations
- Extracted integer `image_num` from strings like "f 38" → `38` and "IMG_0038" → `38`
- Flattened nested plaintiff/defendant objects into string arrays
- Generated concatenated `full_text` for similarity matching

---

## Step 2: Web App - Case Explorer & Image Statistics

### Architecture
- **Backend:** Flask (`webapp/app.py`) - serves static files and JSON datasets
- **Frontend:** Vanilla JS/HTML/CSS - client-side filtering, sorting, aggregation

### Page 1: Case Explorer
- Side-by-side view of Human GT (left) and AI HTR (right)
- **Features:**
  - Image number filter (exact match)
  - Text search across Case IDs, names, full text
  - Color-coded entity tags: Plaintiffs (blue), Defendants (red), Locations (green)

### Page 2: Image Statistics
- Aggregated case counts per `image_num`
- **Delta metric:** `AI_Count - Human_Count`
  - Green (Δ=0): Perfect alignment
  - Orange/Red (|Δ|>2): Potential split cases or hallucinations
- Sortable columns for quick issue identification

---

## Step 3: Similarity Engine

### Implementation: `calculate_similarity(gt_case, ai_case)` → Score (0-100)

### A. Name Matching (Primary Signal, ~75% weight)
- **Method:** Concatenate all plaintiffs + defendants into single strings
- **Algorithm:** `rapidfuzz.token_sort_ratio` - tokenizes, sorts alphabetically, then compares
- **Why:** Handles OCR errors ("Thomas" vs "Thornas") and word order differences

### B. Context Matching (Bonus Signals)
| Field | Algorithm | Rationale |
|-------|-----------|-----------|
| County | `partial_ratio` | Handles spelling variations ("Herts" vs "Hertfordshire") |
| Plea | `token_set_ratio` | GT has short labels ("trespass"); AI has long descriptions |

### C. Size Penalty
- Penalizes score if person count differs significantly between cases
- Prevents false positives where names coincidentally match but case structure differs

---

## Step 4: Reconciliation Algorithm

### The "Greedy Trap" Problem
Sequential matching creates "first-come, first-served" resource contention:
- `GT_Case_A` matches `AI_Case_1` at 85% → locked
- `GT_Case_B` matches `AI_Case_1` at 99% → loses its best match

### Solution: Maximum Weight Bipartite Matching (Hungarian Algorithm)
- Evaluates ALL potential assignments simultaneously
- Maximizes **total system accuracy**, not individual local maximums
- Implementation: `scipy.optimize.linear_sum_assignment`

### The "Two-Slot" Matrix Strategy
To handle split cases:
1. **Candidate Filtering:** For GT case on Image N, only consider AI cases from N-1, N, N+1
2. **Double Rows:** Create 2 rows per GT case in the cost matrix (Slot 1 and Slot 2)
3. **Assignment:**
   - Most cases fill only Slot 1 (Single Match)
   - Split cases fill both slots (Split-Merge)

### Merge Logic for Split Cases
When one GT maps to two AI cases:
1. Sort by `image_num` (top fragment first)
2. Generate new integer ID (starting at 10000)
3. **Data Fusion:**
   - Combine plaintiff/defendant lists
   - Store per-case breakdown: `plaintiffs_by_case`, `defendants_by_case`
   - Concatenate text with `[OVERLAP_SPLIT]` separator
   - Store individual scores in `score` map

### Output Files
- **`split_cases_report.json`**: Log of all detected split-merges
- **`master_reconciliation.json`**: Complete reconciliation with all metadata

---

## Step 5: Web App - Reconciliation Dashboard

### Design: Match Card Layout
Each reconciliation pair displayed as a card:
- **Header:** Score badge (color-coded), Status badge (Split-Merge/Single Match), Image #
- **Body:** Two columns - Human GT (left) vs AI Prediction (right)
- **Match Highlighting:** County/Plea fields show ✓ when values match

### Split-Merge Visualization
- **Color Distinction:**
  - First AI case: Blue plaintiffs, Red defendants
  - Second AI case: Orange plaintiffs, Purple defendants
- **Pipe separator (`|`)** between constituent case entities
- **"Merged from"** section shows constituent AI case IDs with individual scores

### Summary Statistics
| Metric | Value |
|--------|-------|
| Total Pairs | 838 |
| Split-Merges | 147 |
| Avg Score | 78.2% |
| >80% Match | 383 |

### Filters & Sorting
- **Status:** All / Split-Merges Only / Single Matches Only
- **Sort by:** Score (High→Low / Low→High), F1 (High→Low / Low→High), Image #, Human ID
- **Image #:** Exact match filter
- **Case ID:** Search by Human or AI ID

### Card Footer: Accuracy Metrics
Each card displays accuracy metrics in the footer:
- **County:** ✓ or ✗ (exact match)
- **Plea:** ✓ or ✗ (token overlap match)
- **Precision / Recall / F1:** Percentage with color coding (🟢 ≥80%, 🟠 50-80%, 🔴 <50%)

---

## Step 6: Accuracy Metrics Implementation

> **Baseline Results:** County Match 69.8%, Plea Match 87.0%, Avg Precision 80.2%, Avg Recall 74.7%, Avg F1 76.8%

### 6.1 Initial Accuracy Metrics ✅ COMPLETE

**Implementation:** `calculate_accuracy_metrics()` function in `reconciliation.py`

| Metric | Formula | Applied To | Question Answered |
|--------|---------|------------|-------------------|
| **Accuracy** | Exact match (case-insensitive) | County | Does AI county match GT county? |
| **Accuracy** | Token set ratio ≥ threshold | Plea | Does AI plea match GT plea concept? |
| **Precision** | TP / (TP + FP) | Plaintiff+Defendant names | "Of all the names AI found, how many were in GT?" |
| **Recall** | TP / (TP + FN) | Plaintiff+Defendant names | "Of the names in GT, how many did AI find?" |
| **F1 Score** | 2 × (P × R) / (P + R) | Names | Harmonic mean of Precision & Recall |

**JSON Structure (added to each case in `master_reconciliation.json`):**
```json
"accuracy_metrics_v1": {
  "county_match": true,
  "plea_match": true,
  "name_precision": 0.75,
  "name_recall": 0.80,
  "name_f1": 0.77
}
```

### 6.2 UI: Accuracy Tab & Analysis Features ✅ COMPLETE

**New "Accuracy" Tab (Tab 4):**
- Summary stats header: County Match %, Plea Match %, Avg Precision, Avg Recall, Avg F1
- Sortable table with all metrics per case
- **Default sort:** F1 ascending (lowest first) to identify problem cases
- Filters: Status, Image #, Case ID

**Reconciliation Tab Enhancement:**
- ✅ Replaced "Confidence" dropdown with "Sort by" dropdown
- ✅ Sort options: Score, F1, Image #, Human ID (ascending/descending)
- ✅ Added accuracy metrics footer to each card (County, Plea, Precision, Recall, F1)
- ✅ Color-coded metrics (green ≥80%, orange 50-80%, red <50%)

### 6.3 Accuracy Improvement Strategies

After identifying low-performing cases through Step 6.2, apply these techniques:

#### A. Name Matching Improvements

**Current Problem:** Direct string comparison fails on fuzzy matches

**Solutions:**
1. **Fuzzy matching for name comparison:** When checking if AI name exists in GT list, use `rapidfuzz` with threshold (e.g., 80%) instead of exact match
2. **Ignore non-name terms:** Create stopword list for terms that appear in name arrays but aren't actual names:
   - Titles: "esq", "Mr", "Ms", "junior", "senior"
   - These should be identified empirically from low-accuracy cases

**Critical Insight - Plaintiff/Defendant List Structure:**
The lists contain MORE than just names. Example structure:
```
["Anurag", "Subedi", "of Bethlehem", "data scientist", "John", "Doe", "of NYC", "doctor"]
```
This represents TWO people with their locations and occupations mixed in. The matching algorithm must account for this pattern.

#### B. County Matching
- **Expectation:** Should be straightforward exact match
- **Edge cases:** Abbreviations ("Herts" vs "Hertfordshire") - already handled by `partial_ratio`

#### C. Plea Matching Improvements

**Problem:** GT and AI plea fields may mean the same thing but not match exactly

| AI Plea | Human Plea | Should Match? |
|---------|------------|---------------|
| "trespass" | "trespass: taking" | ✅ Yes |
| "trespass" | "trespass: abduction of servant" | ✅ Yes |
| "debt" | "debt execution for damages" | ✅ Yes |
| "" | "" | ✅ Yes (both empty) |

**Solution:** Check if GT plea *contains* AI plea (or vice versa), or use token overlap

### 6.4 Accuracy Versioning

**Requirement:** Preserve both initial and improved accuracy for comparison/demonstration

**JSON Structure:**
```
"accuracy_metrics_v1": { ... },  // Initial calculation
"accuracy_metrics_v2": { ... }   // After improvements
```

**UI Display:** Show both versions side-by-side to demonstrate improvement

### 6.5 Missing Cases Analysis (TODO)

**Problem:** 838 reconciled pairs vs ~909 GT cases = ~71 missing

**Investigation Steps:**
1. Extract all `human_case_id` values from `master_reconciliation.json`
2. Extract all `human_case_id` values from `KB_Table_Parsed.json`
3. Find set difference to identify unmatched GT cases
4. Analyze: Were they filtered out by threshold? No AI candidates in window?

**Possible Causes:**
- Match score below threshold (e.g., <50%)
- No AI cases in N-1, N, N+1 window
- Edge cases at document boundaries (first/last images)

---

## Step 7: Network Analysis

### VersatileDigraph Overview
Custom directed graph class supporting:
- Nodes with numeric values
- Weighted, named edges
- Degree calculations (`in_degree`, `out_degree`)
- Graph visualization (Graphviz, Bokeh)

### Potential Network Models

| Network Type | Nodes | Edges | Weight | Insight |
|--------------|-------|-------|--------|---------|
| Litigation Network | Individuals | Plaintiff → Defendant | # of cases | Who sues whom? |
| Co-Defendant Network | Individuals | Defendant ↔ Defendant | # shared cases | Who appears together? |
| County Network | Counties | County ↔ County | Cross-county cases | Geographic patterns |

### Data Structures Needed

**1. Individual Statistics:**
```
{
  "full_name": "William Bordi",
  "defendant_count": 5,
  "plaintiff_count": 2,
  "counties": ["Devon", "Cornwall"],
  "descriptions": ["Knight"]
}
```

**2. County Statistics:**
```
{
  "case_count": 150,
  "unique_plaintiffs": 120,
  "unique_defendants": 280
}
```

### "Power Broker" Analysis
- **High in_degree:** Frequently sued (vulnerability)
- **High out_degree:** Frequently suing (aggression)
- **Total degree:** Overall legal activity/influence

### Data Source
- Use original `AI_HTR_Output.json` (has structured firstName/lastName)
- Not standardized data (which only has flat string arrays)

---

## Step 8: Network Analysis UI Tab

- Display top N most active individuals
- Cases by county visualization
- Interactive network graph 
- Centrality metrics display

---


---

## File Structure

```
capstone-project-ansc25/
├── datasets/
│   ├── AI_HTR_Output.json          # Raw AI transcription
│   ├── KB_Table_Parsed.json        # Parsed human ground truth
│   ├── standardized_ai_data.json   # Processed AI data
│   ├── standardized_human_data.json
│   ├── master_reconciliation.json  # Final reconciliation output
│   └── split_cases_report.json     # Split-merge log
├── webapp/
│   ├── app.py                      # Flask server
│   └── static/
│       ├── index.html
│       ├── style.css
│       └── script.js
├── parse_ai_json_file.py           # AI data preprocessing
├── parse_kb_html_file.py           # Human data scraping
├── reconciliation.py               # Core reconciliation algorithm
├── versatile_digraph.py            # Graph class for network analysis
└── PROJECT_DOCUMENTATION.md        # This file
```



---

## Technical Dependencies

```
flask
beautifulsoup4
rapidfuzz
numpy
pandas
scipy
bokeh
graphviz
```

---

## Configuration & Thresholds

All tunable thresholds are centralized in `reconciliation.py` CONFIG dictionary:

```python
CONFIG = {
    # --- Similarity Engine Thresholds ---
    "similarity_threshold": 50.0,          # Minimum score to consider a match
    "county_bonus_threshold": 85,          # partial_ratio threshold for county bonus
    "plea_bonus_threshold": 70,            # token_set_ratio threshold for plea bonus
    "size_penalty_threshold": 4,           # Difference in person count before penalty
    
    # --- Accuracy Metrics Thresholds ---
    "name_match_threshold": 80,            # Fuzzy match threshold for name comparison
    "plea_containment_threshold": 70,      # token_set_ratio threshold for plea accuracy
    
    # --- Weight Configuration ---
    "name_weight": 0.75,                   # Weight for name score in similarity
    "county_bonus": 15,                    # Bonus points for county match
    "plea_bonus": 10,                      # Bonus points for plea match
    "size_penalty": 20,                    # Penalty for large size difference
}
```
---

## Notes for AI Agent

> **Context for continuation:** This section contains critical implementation details and gotchas discovered during development.

### Key Files to Understand First
1. **`reconciliation.py`** - Core algorithm; contains:
   - `CONFIG` dictionary with all tunable thresholds
   - `calculate_accuracy_metrics()` function for precision/recall/F1
   - `KingsBenchReconciler` class with `calculate_similarity()` and Hungarian algorithm
2. **`webapp/static/script.js`** - All UI rendering logic:
   - `renderReconciliation()`, `createMatchCard()`, `createColumnContent()`
   - `renderAccuracy()`, `renderAccuracyTable()`, `sortAccuracy()` (new)
   - `createAccuracyMetricsBar()` for card footer
3. **`master_reconciliation.json`** - Output of reconciliation; each object has:
   - `human_data`, `reconciled_ai_data`, `is_split_merge`
   - `accuracy_metrics_v1` with county_match, plea_match, precision, recall, f1

### Data Structure Quirks

**Split-Merge Cases:**
- `is_split_merge: true` indicates one GT matched two AI cases
- `constituent_ai_cases: [id1, id2]` lists the original AI case IDs
- `plaintiffs_by_case` and `defendants_by_case` store entities per constituent case (for UI color distinction)
- `score` is an object `{"id1": 77.1, "id2": 80.2}` not a single number

**Name Arrays:**
- NOT just names! Include locations and occupations: `["John", "Smith", "of London", "merchant"]`
- This is critical for accuracy calculation - can't do simple string matching

### UI Architecture

**Page Switching:** `showPage(pageId)` toggles `.page.active` class
**Data Loading:** `fetchData()` loads all JSONs on page load, stores in global variables
**Filtering:** Each tab has its own filter function that re-renders with filtered data

### Known Issues & Edge Cases

1. **Image Number Alignment:** Human uses "f 38" (face) / "d 153" (dorse); AI uses "IMG_0038". Both converted to integer `image_num`
2. **CSS Flex Height Bug:** Cards initially had 0 height due to `overflow: hidden` on parent - fixed with `flex-shrink: 0`
3. **PowerShell Syntax:** Use `;` not `&&` for command chaining on Windows

### Accuracy Implementation Details

**County Accuracy (Implemented):** Case-insensitive exact match
```python
metrics["county_match"] = (gt_county == ai_county) if gt_county and ai_county else False
```

**Plea Accuracy (Implemented):** Token set ratio with threshold (CONFIG: 70)
```python
best_score = max(fuzz.token_set_ratio(gt_plea, ai_plea), fuzz.token_set_ratio(gt_plea, ai_plea_details))
metrics["plea_match"] = best_score >= CONFIG["plea_containment_threshold"]
```

**Name Precision/Recall (Implemented):**
- Fuzzy matching with `fuzz.ratio()` and threshold (CONFIG: 80)
- Each token in name arrays compared independently
- Precision: % of AI names matching GT; Recall: % of GT names found by AI

**Future Improvements (v2):**
- Add stopword filtering for non-name terms ("of", "esq", occupations)
- Potentially reconstruct full names from token sequences

### Running the Pipeline

```powershell
# Regenerate reconciliation (after modifying reconciliation.py)
cd C:\Users\anura\dsci321_kings_bench\capstone-project-ansc25
python reconciliation.py

# Start Flask server
cd webapp
python app.py
# Access at http://localhost:5000
```


### Next Immediate Steps

1. Analyze missing ~71 GT cases (not reconciled)
2. Begin network analysis implementation (Step 7/Step 8)

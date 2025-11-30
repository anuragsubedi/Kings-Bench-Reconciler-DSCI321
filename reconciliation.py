import json
import numpy as np
import pandas as pd
from rapidfuzz import fuzz
from scipy.optimize import linear_sum_assignment
from collections import defaultdict

class KingsBenchReconciler:
    def __init__(self, gt_data, ai_data):
        self.gt_data = gt_data
        self.ai_data = ai_data
        
        # Counter for generating new Integer IDs for merged cases
        self.merge_id_counter = 10000
        
        # Pre-indexing AI data by image_num for O(1) lookup during candidate filtering
        self.ai_by_image = defaultdict(list)
        for idx, case in enumerate(ai_data):
            # Storing original index to track back later
            self.ai_by_image[case['image_num']].append((idx, case))

    def calculate_similarity(self, gt_case, ai_case):
        """
        Phase 2: The Art of Similarity
        Returns a score 0-100.
        """
        # 1. Construct Comparison Strings
        # Join lists into single strings for fuzzy comparison
        gt_names = " ".join(gt_case.get('plaintiffs', []) + gt_case.get('defendants', []))
        ai_names = " ".join(ai_case.get('plaintiffs', []) + ai_case.get('defendants', []))
        
        # 2. Name Matching (Heavy Weight)
        name_score = fuzz.token_sort_ratio(gt_names, ai_names)
        
        # 3. Context Bonus (County)
        context_score = 0
        gt_county = str(gt_case.get('county', '')).lower()
        ai_county = str(ai_case.get('county', '')).lower()

        # Partial ratio helps matches like "Herts" vs "Hertfordshire"        
        if fuzz.partial_ratio(gt_county, ai_county) > 80:
            context_score += 15
            
        # Plea check (if available in AI) - usually hard for AI, but we check just in case
        # TODO: Add plea field to AI data and check if it matches the GT plea here
            
        # 4. Size Penalty
        # If GT has 2 names and AI has 10, reduce confidence
        gt_len = len(gt_case.get('plaintiffs', [])) + len(gt_case.get('defendants', []))
        ai_len = len(ai_case.get('plaintiffs', [])) + len(ai_case.get('defendants', []))
        size_diff = abs(gt_len - ai_len)
        if size_diff > 5:
            penalty = 20
        else:
            penalty = 0

        # Final calculation
        final_score = (name_score * 0.8) + context_score - penalty
        return max(0, min(100, final_score))

    def run_reconciliation(self, similarity_threshold=50.0):
        """
        Phase 3: The Great Reconciliation (Two-Slot Assignment)
        """
        num_gt = len(self.gt_data)
        num_ai = len(self.ai_data)
        
        # 1. The Two-Slot Setup
        # We need 2 rows for every GT case (Slot A and Slot B) to allow splitting.
        # Matrix shape: (2 * GT) x (AI)
        # We initialize with a high cost (infinity) so unrelated cases are never picked.
        cost_matrix = np.full((num_gt * 2, num_ai), 10000.0)
        
        print(f"Building Cost Matrix for {num_gt} GT cases and {num_ai} AI candidates...")
        
        # 2. Fill Matrix (Sparse approach using N-1, N, N+1)
        for gt_idx, gt_case in enumerate(self.gt_data):
            img_n = gt_case['image_num']
            
            # Candidate Filtering: Get indices of AI cases in N-1, N, N+1
            candidates = []
            for i in range(img_n - 1, img_n + 2):
                candidates.extend(self.ai_by_image[i])
            
            for ai_global_idx, ai_case in candidates:
                # Calculate Similarity
                score = self.calculate_similarity(gt_case, ai_case)
                
                if score >= similarity_threshold:
                    # Convert Score to Cost (100 - Score)
                    cost = 100.0 - score

                    # Assign cost to BOTH slots for this GT case
                    # Slot 1 (Primary)
                    cost_matrix[gt_idx, ai_global_idx] = cost
                    # Slot 2 (Secondary - for split cases)
                    cost_matrix[gt_idx + num_gt, ai_global_idx] = cost

        print("Solving Maximum Weight Bipartite Matching...")
        # 3. The Solver (Hungarian Algorithm)
        row_indices, col_indices = linear_sum_assignment(cost_matrix)
        
        # 4. Parse Results
        raw_matches = defaultdict(list)
        
        for row, col in zip(row_indices, col_indices):
            # Check the actual cost. If it's 10000, the solver forced a match 
            # where none existed (shouldn't happen with our filtering, but good safety).
            cost = cost_matrix[row, col]
            if cost >= 9000: 
                continue # Ignore forced matches between unrelated cases
                
            similarity = 100.0 - cost

            # Map the row back to the original GT index
            # If row is 500 and num_gt is 500, then actual_gt_idx is 0 (Slot 2)
            actual_gt_idx = row % num_gt
            
            match_data = {
                "ai_case": self.ai_data[col],
                "score": similarity
            }
            raw_matches[actual_gt_idx].append(match_data)
            
        return self.generate_reports(raw_matches)

    def generate_reports(self, raw_matches):
        """
        Generates the two JSON artifacts:
        - split_cases_report.json: A list of split cases with their constituent AI IDs and merged ID.
        - master_reconciliation.json: A list of all reconciled cases with their human and AI data.
        """
        split_cases_report = []
        master_reconciliation = []
        
        # Iterate through matched results
        for gt_idx, matched_ai_list in raw_matches.items():
            gt_case = self.gt_data[gt_idx]
            
            # Check for Split
            is_split = len(matched_ai_list) > 1
            
            if is_split:
                # --- LOGIC FOR SPLIT MERGE ---
                
                # 1. Sort matches by image number (Top -> Bottom)
                sorted_matches = sorted(matched_ai_list, key=lambda x: x['ai_case']['image_num'])
                
                # 2. Generate New Integer ID
                reconciled_id = self.merge_id_counter
                self.merge_id_counter += 1
                
                # 3. Create the Merged AI Object (Mirroring source schema)
                # We concatenate lists to preserve all data for Phase 4 metrics
                merged_plaintiffs = []
                merged_defendants = []
                merged_places = []
                text_segments = []
                constituent_ids = []
                score_map = {}

                for m in sorted_matches:
                    case = m['ai_case']
                    merged_plaintiffs.extend(case.get('plaintiffs', []))
                    merged_defendants.extend(case.get('defendants', []))
                    merged_places.extend(case.get('places', []))
                    text_segments.append(case.get('full_text', ''))
                    constituent_ids.append(case['ai_caseid'])
                    score_map[str(case['ai_caseid'])] = m['score']

                reconciled_ai_object = {
                    "reconciled_id": reconciled_id,
                    "is_split_merge": True,
                    "constituent_ai_cases": constituent_ids,
                    "source": "ai_htr_merged",
                    
                    # Merged Data Fields
                    "image_num": sorted_matches[0]['ai_case']['image_num'], # Use top image
                    "county": sorted_matches[0]['ai_case'].get('county', ''), # Use top county
                    "plaintiffs": merged_plaintiffs,
                    "defendants": merged_defendants,
                    "places": merged_places,
                    "full_text": " [OVERLAP_SPLIT] ".join(text_segments),
                    
                    # Consistent Score Structure
                    "score": score_map
                }
                
                # Add to Split Report
                split_cases_report.append({
                    "human_CaseId": gt_case.get('human_case_id'),
                    "AI_CaseIds": constituent_ids,
                    "merged_AI_CaseId": reconciled_id,
                    "match_scores": score_map
                })
                
            else:
                # --- LOGIC FOR SINGLE MATCH ---
                single_match = matched_ai_list[0]
                original_case = single_match['ai_case']
                
                # Create a copy to avoid mutating original data
                reconciled_ai_object = original_case.copy()
                
                # Add Metadata
                reconciled_ai_object['reconciled_id'] = original_case['ai_caseid']
                reconciled_ai_object['is_split_merge'] = False
                
                # Consistent Score Structure (Dictionary)
                reconciled_ai_object['score'] = {
                    str(original_case['ai_caseid']): single_match['score']
                }

            # Add to Master JSON
            master_reconciliation.append({
                "human_CaseId": gt_case.get('human_case_id'),
                "human_data": gt_case, 
                "reconciled_ai_data": reconciled_ai_object
            })
            
        return split_cases_report, master_reconciliation

# ---  EXECUTION FOR DEMO ---

# 1. Load your standardized data from actual JSON files
with open("datasets/KB_Table_Parsed.json", "r", encoding="utf-8") as f:
    human_gt_sample = json.load(f)

with open("datasets/standardized_ai_data.json", "r", encoding="utf-8") as f:
    ai_htr_sample = json.load(f)

# 2. Initialize Reconciler
reconciler = KingsBenchReconciler(human_gt_sample, ai_htr_sample)

# 3. Run Pipeline
split_report, master_json = reconciler.run_reconciliation()

# 4. Save Outputs (Printing for preview)
# Save the split cases report to a JSON file
with open("datasets/split_cases_report.json", "w", encoding="utf-8") as f:
    json.dump(split_report, f, indent=2, ensure_ascii=False)
print("Split cases report saved to datasets/split_cases_report.json")

# Save the master reconciliation JSON to a file
with open("datasets/master_reconciliation.json", "w", encoding="utf-8") as f:
    json.dump(master_json, f, indent=2, ensure_ascii=False)
print("Master reconciliation JSON saved to datasets/master_reconciliation.json")
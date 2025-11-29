### **DSCI-321 Capstone Project: The King's Bench Reconciliation**

Validating Historical Records with Web Scraping, Bipartite Matching, and Network Analysis

## **Project Overview: Your Mission**

Welcome to your final project. You are now a data scientist at a cutting-edge digital humanities lab. Our team has processed hundreds of images of 15th-century legal documents ([AALT Page](http://aalt.law.uh.edu/H6/KB27no799/)) using a powerful AI pipeline. However, like any complex AI, the pipeline is not perfect.

Your mission is to build a Reconciliation Pipeline to validate this AI-generated data against a human-curated "source of truth." You will scrape the truth from the web, algorithmically match it to the messy AI output, calculate rigorous performance metrics, and finally, reveal the hidden social networks of 15th-century England.

## **The Challenge: The "One-to-Two" Problem**

Historical legal cases often span across physical pages.

* The Human View (Ground Truth): A historian sees one legal case, even if it starts on the bottom of page 38 and ends on the top of page 39\. They record it as one entry.  
* The AI View (HTR Data): The AI processes images individually. It might split that single legal case into two separate records (one from Image 38, one from Image 39).

Your Goal: You must design a matching algorithm flexible enough to assign up to two AI records to a single Ground Truth case.

---

## **1\. The Data Sources (Crucial Instructions)**

You are working with two disparate datasets. Understanding how to link them is the most critical part of this assignment.

### **A. The AI Dataset (HTR Output)**

* Format: A large JSON file ([https://coursesite.lehigh.edu/pluginfile.php/9236013/mod\_resource/content/1/htr\_dataset\_799.json](https://coursesite.lehigh.edu/pluginfile.php/9236013/mod_resource/content/1/htr_dataset_799.json)).  
* Content: A list of case objects extracted by the AI.  
* ⚠️ CRITICAL WARNING: The AI records contain a field called "image" (e.g., "f 1"). IGNORE THIS FIELD. It is often an incorrect OCR reading of the page number.  
* The Correct Key: You must use the "source\_image\_directory" key (e.g., "IMG\_0038" or "IMG\_0224").  
  * You will need to parse this string to extract the integer (e.g., 224\) to use for matching.

### **B. The Ground Truth (GT) Dataset**

* Format: HTML Table on a webpage.  
* Source: [https://waalt.uh.edu/index.php/KB27/799](https://waalt.uh.edu/index.php/KB27/799)  
* Or cached version from: [https://coursesite.lehigh.edu/mod/resource/view.php?id=6017346](https://coursesite.lehigh.edu/mod/resource/view.php?id=6017346)  
* The Key: The "Image" column (e.g., "f 38", "d 153").  
  * "f" stands for face (front), "d" stands for dorse (back).  
  * You must parse this string to extract the integer (e.g., 38\) to use for matching.

### **C. The Linkage Logic (The "Window")**

Manuscript digitization is messy. The AI's "Image 38" might not perfectly align with the Historian's "Folio 38." It might be off by one.

---

## **2\. The Four-Phase Pipeline**

### **Phase 1: Acquiring the Truth (Web Scraping)**

Write a Python script to create your "Gold Standard" dataset.

1. Fetch & Parse: Use requests and BeautifulSoup to scrape the Waalt KB27/799 webpage.  Or read in the cached version.  
2. Structure: Convert the HTML table into a clean list of dictionaries.  Or use the cached JSON structure.  
3. Clean:  
   * Split Plaintiff/Defendant strings into lists of individual names.  
   * Parse the Image Field: Convert "f 38" \-\> 38\. This integer is your primary key for the "Candidate Selection" phase.

### **Phase 2: The Art of Similarity**

Create a class/function calculate\_similarity(gt\_case, htr\_case) that returns a score (0-100).

* Name Matching: Use rapidfuzz to compare plaintiff/defendant lists. (Hint: token\_sort\_ratio is useful here).  
* Context Matching: Bonus points for matching County or Plea types.  
* Size Penalty: If the GT case has 1 defendant, and the AI case has 10, they are likely not a match.

### **Phase 3: The Great Reconciliation ("Two-Slot" Assignment)**

This is the core logic puzzle. You need to match GT cases to AI cases using Maximum Weight Bipartite Matching (scipy.optimize.linear\_sum\_assignment), but with a twist: A GT Case might be split across two AI records.

1. Candidate Filtering: For every GT case (Image N) find all AI cases from Images `𝑁−1,𝑁,𝑁+1`  
   Do not compare the whole database to itself.  
2. The "Two-Slot" Matrix:  
   * To allow a GT case to match two AI fragments, you must represent the GT case twice in your cost matrix.  
   * If you have 1 GT case and 5 AI candidates, your matrix should be `2×52×5`  
   * If row 0 (GT\_Slot\_1) matches AI\_Candidate\_A, and row 1 (GT\_Slot\_2) matches AI\_Candidate\_B, you have successfully reconciled a split case.  
3. Solve & Threshold: Run the linear assignment solver. Filter out matches with low similarity scores (e.g., \< 50%). Merge the text of the two matched AI records if a split is detected.

### **Phase 4: Evaluation & Network Analysis**

1. Calculate Metrics: Compare your reconciled pairs.  
   * Accuracy: For County and Plea Type.  
   * Precision: Of the names the AI found, how many were in the GT?  
   * Recall: Of the names in the GT, how many did the AI find?  
   * F1-Score: The harmonic mean of Precision and Recall.  
2.   
3. Network Graph: Use your VersatileDigraph class to build a network from the validated data.  
   * Who are some of the "Power Brokers" (highest degree centrality)?  
   * Visualize the sub-network of the most connected individual.

---

## **3\. Deliverables**

### **A. The Code Repository**

Regular commits are required. Your repo must contain:

* scraper.py: Your web scraping logic.  
* reconciliation.py: The similarity engine and the bipartite matching logic.  
* analysis.py: The network analysis and metric calculations.  
* tests/: Unit tests for your similarity function.

### **B. The Final Presentation (40% of Grade)**

Instead of a written report, you will deliver a professional technical presentation (under 5 minutes, 5-7 slides) to the class (representing the "Digital Humanities Lab Directors").

Presentation Requirements:

1. The Data Strategy: How did you scrape the GT and map IMG\_0224 to f 224?  
2. The Algorithm: Explain your similarity heuristic and visually explain the "Two-Slot" bipartite matching solution.  
3. The Results: Display your Performance Table (Precision/Recall/F1). Be honest—did the AI do well?  
4. Historical Insight: Show a visualization of a part of the social network. Who is the central figure in this dataset?  
5. Reflection: What was the hardest part of cleaning 15th-century data?

---

## **4\. Grading Rubric**

| Criterion | Weight | Description |
| :---- | :---- | :---- |
| 1\. Data Engineering (Scraping & Parsing) | 15% | Script correctly scrapes the Waalt website. Data is structured efficiently. The critical logic mapping source\_image\_directory (AI) to Image (GT) is implemented correctly. |
| 2\. Algorithmic Logic (Matching Pipeline) | 25% | The similarity heuristic is logical and robust. The "Two-Slot" Bipartite Matching is correctly implemented (handling the 1-to-2 relationship). The  `𝑁±1window optimization is used.`  |
| 3\. Evaluation & Metrics | 10% | Code correctly calculates Accuracy, Precision, Recall, and F1-Score. Logic for True Positives/False Positives regarding name lists is accurate. |
| 4\. Network Analysis & Code Quality | 10% | The VersatileDigraph is applied correctly to the validated data. Code is clean, modular, and includes unit tests. |
| 5\. Final Presentation | 40% | Clear, professional delivery. Visual aids effectively explain the complex "Two-Slot" algorithm. Results are presented clearly. Insights into the historical network are compelling. |

### **Hints for Success**

* Look at the JSONs first: Open the files. Notice that the AI's defendants list is a list of objects, while the GT defendants list is a flat list of strings. You will need to normalize these before comparing.  
* Don't Panic on Low Scores: 15th-century HTR is hard. If your F1 score is 60%, that is a result. If your code calculates that 60% correctly, you get an A.  
* Use the Window: If you try to match every GT case against every AI case, your code will run forever. Use the Image Number filtering.

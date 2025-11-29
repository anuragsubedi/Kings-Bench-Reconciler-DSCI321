# **Dataset Documentation: King's Bench Plea Roll (KB 27/799)**

## **1\. Overview**

This dataset consists of approximately **250 high-resolution digital images** representing a 15th-century English legal manuscript. The physical source is a **Plea Roll (Rotulus Placitorum)** from the Court of King's Bench, dated to the **Hilary Term of 1461** (39 Henry VI). The physical document is currently maintained by the O'Quinn Law Library at the University of Houston.

## **2\. Physical Structure & Terminology**

Unlike modern bound books (codices), this document is bound in the **"Exchequer Style."** The parchment sheets, known as **membranes**, are stacked and sewn together at the top edge (the head).

* **Recto (Face):** The primary side of the membrane. In this dataset, indices `IMG_0001.JPG` to `IMG_0125.JPG` represent the Recto side.  
* **Dorse (Back):** The reverse side of the membrane. The remaining images in the dataset represent the Dorso side.

## **3\. Image Composition & Segmentation**

Due to the extreme vertical length of the physical parchment membranes (often exceeding the field of view of standard digitization rigs), the physical document has been segmented during capture.

**Note**: The digitization process utilized a vertical "sliding window" approach rather than disjoint segmentation. Since the physical membranes are significantly longer than the capture frame, the "Top" image and "Bottom" image of a single membrane share a significant vertical overlap region (potentially 20-30% of the surface area).

**Digitization Mapping:**

* **1 Physical Membrane ≈ 2 Digital Images:** A single physical membrane is typically captured across two overlapping or consecutive images (e.g., Top Half and Bottom Half).  
* **Reconstruction:** To view a full physical "page," one would generally need to vertically stitch two consecutive images from the dataset.

## **4\. Content Granularity & Segmentation Challenges**

The textual content flows continuously down the membrane, creating unique segmentation challenges for machine learning or transcription tasks:

* **Multi-Case Layout:** A single image/membrane typically contains records for **multiple distinct legal cases**. These are visible as paragraph blocks separated by spacing or marginalia.  
* **Case Fragmentation:** Because the physical membrane is split across two digital images:  
  * **The "Split-Case" Scenario:** A single legal case may be **visually cut off** at the bottom of one image and continued at the top of the next.   
  * A single legal case may span across two physical membranes (ending at the bottom of Membrane A and continuing at the top of Membrane B).
  * **The "Duplicate Instance" Scenario:** Due to the significant overlap between consecutive images, a short legal case located in the middle of the physical membrane may appear **fully intact in both images**.

* *Implication:* The dataset might contains redundant samples. A model might encounter the exact same visual block of text (pixel-for-pixel) in `IMG_0003.JPG` and again in `IMG_0004.JPG`.
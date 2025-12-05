import pytest
from rapidfuzz import fuzz

# Simulate the CONFIG value relevant for plea containment
PLEA_CONTAINMENT_THRESHOLD = 70  # as in reconciliation.py

def plea_containment_match(gt_plea, ai_plea, ai_plea_details):
    """
    Replicates the plea containment logic from reconciliation.py.
    Returns True if the match is above PLEA_CONTAINMENT_THRESHOLD.
    """
    gt_plea = (gt_plea or "").strip().lower()
    ai_plea = (ai_plea or "").strip().lower()
    ai_plea_details = (ai_plea_details or "").strip().lower()

    if gt_plea and (ai_plea or ai_plea_details):
        score_short = fuzz.token_set_ratio(gt_plea, ai_plea) if ai_plea else 0
        score_long = fuzz.token_set_ratio(gt_plea, ai_plea_details) if ai_plea_details else 0
        best_score = max(score_short, score_long)
        return best_score >= PLEA_CONTAINMENT_THRESHOLD
    elif not gt_plea and not ai_plea:
        # Both empty = match
        return True
    else:
        return False

@pytest.mark.parametrize("gt_plea,ai_plea,ai_plea_details,expected", [
    # Exact match (identical strings)
    ("trespass", "trespass", "", True),
    # Partial match (token containment)
    ("debt", "action of debt", "", True),
    ("detaining cattle", "", "for detaining cattle beyond term", True),
    # High fuzzy match (typo/inexact) - threshold test
    ("trespass", "trespas", "", True),  # 1 character omission
    ("detinue", "detinew", "", True),  # common ocr error
    # Below threshold: very different
    ("trespass", "debt", "", False),
    ("detinue", "", "trespass", False),
    # Empty ground truth and empty ai_plea both: True
    ("", "", "", True),
    # GT empty, AI not empty: False
    ("", "trespass", "trespass", False),
    # AI empty, GT not: False
    ("trespass", "", "", False),
    # Token overlap but below threshold
    ("trespass for breaking close", "action of debt", "", False),
    # Plea present only in ai_plea_details, should trigger match
    ("trespass", "", "This is a long description involving trespass", True),
    # Lowercasing and trim
    (" TRespass ", "trespass", "", True),
])
def test_plea_containment(gt_plea, ai_plea, ai_plea_details, expected):
    result = plea_containment_match(gt_plea, ai_plea, ai_plea_details)
    assert result == expected, f"For GT: '{gt_plea}', AI: '{ai_plea}', Details: '{ai_plea_details}' got {result} (expected {expected})"


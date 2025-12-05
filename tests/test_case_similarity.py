import unittest

from reconciliation import KingsBenchReconciler

class TestCaseSimilarity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # We don't need full files for this test; just dummy lists so we can get a reconciler instance.
        cls.reconciler = KingsBenchReconciler([], [])
    
    def test_identical_cases(self):
        gt_case = {
            "county": "Herts",
            "plea": "trespass",
            "plaintiffs": ["John", "Smith", "of London"],
            "defendants": ["William", "Brown", "of Oxford"],
            "full_text": "John Smith of London accuses William Brown of Oxford of trespass"
        }
        ai_case = {
            "county": "Herts",
            "plea": "trespass",
            "plaintiffs": ["John", "Smith", "of London"],
            "defendants": ["William", "Brown", "of Oxford"],
            "full_text": "John Smith of London accuses William Brown of Oxford of trespass"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        self.assertGreaterEqual(score, 98)

    def test_name_typo(self):
        gt_case = {
            "county": "Herts",
            "plea": "trespass",
            "plaintiffs": ["Thomas", "Baker"],
            "defendants": ["Henry", "Hill"],
            "full_text": "Thomas Baker accuses Henry Hill of trespass"
        }
        ai_case = {
            "county": "Herts",
            "plea": "trespass",
            "plaintiffs": ["Thornas", "Baker"],  # Typo in name
            "defendants": ["Henry", "Hill"],
            "full_text": "Thornas Baker accuses Henry Hill of trespass"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        # Should still be high due to fuzzy matching
        self.assertGreaterEqual(score, 80)

    def test_county_mismatch(self):
        gt_case = {
            "county": "Hertfordshire",
            "plea": "debt",
            "plaintiffs": ["Emma", "Clark"],
            "defendants": ["Samuel", "Moore"],
            "full_text": "Emma Clark sues Samuel Moore for debt"
        }
        ai_case = {
            "county": "Kent",
            "plea": "debt",
            "plaintiffs": ["Emma", "Clark"],
            "defendants": ["Samuel", "Moore"],
            "full_text": "Emma Clark sues Samuel Moore for debt"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        # Should be noticeably lower because county doesn't match
        self.assertLess(score, 90)

    def test_plea_partial_match(self):
        gt_case = {
            "county": "Essex",
            "plea": "trespass: taking",
            "plaintiffs": ["Alice", "Walker"],
            "defendants": ["Brian", "Stone"],
            "full_text": "Alice Walker accuses Brian Stone of trespass: taking"
        }
        ai_case = {
            "county": "Essex",
            "plea": "trespass",
            "plaintiffs": ["Alice", "Walker"],
            "defendants": ["Brian", "Stone"],
            "full_text": "Alice Walker accuses Brian Stone of trespass"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        # Should still get a bonus for partial plea match
        self.assertGreaterEqual(score, 88)

    def test_plea_longer_on_ai(self):
        gt_case = {
            "county": "Suffolk",
            "plea": "debt",
            "plaintiffs": ["Edward", "White"],
            "defendants": ["Clara", "Turner"],
            "full_text": "Edward White sues Clara Turner for debt"
        }
        ai_case = {
            "county": "Suffolk",
            "plea": "debt execution for damages",
            "plaintiffs": ["Edward", "White"],
            "defendants": ["Clara", "Turner"],
            "full_text": "Edward White sues Clara Turner for debt execution for damages"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        self.assertGreaterEqual(score, 88)

    def test_extra_party_in_ai(self):
        gt_case = {
            "county": "Norfolk",
            "plea": "trespass",
            "plaintiffs": ["Isabel", "Green"],
            "defendants": ["Derek", "Wells"],
            "full_text": "Isabel Green accuses Derek Wells of trespass"
        }
        ai_case = {
            "county": "Norfolk",
            "plea": "trespass",
            "plaintiffs": ["Isabel", "Green"],
            "defendants": ["Derek", "Wells", "of Cambridge"],
            "full_text": "Isabel Green accuses Derek Wells of trespass"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        # There is a size penalty for extra defendant
        self.assertLess(score, 90)

    def test_missing_party_in_ai(self):
        gt_case = {
            "county": "York",
            "plea": "trespass",
            "plaintiffs": ["George", "Fox", "of York"],
            "defendants": ["Harry", "King"],
            "full_text": "George Fox of York accuses Harry King of trespass"
        }
        ai_case = {
            "county": "York",
            "plea": "trespass",
            "plaintiffs": ["George", "Fox"],
            "defendants": ["Harry", "King"],
            "full_text": "George Fox accuses Harry King of trespass"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        # Should reflect lower precision/recall for missing "of York"
        self.assertLess(score, 95)

    def test_full_mismatch(self):
        gt_case = {
            "county": "Lancashire",
            "plea": "debt",
            "plaintiffs": ["Joan", "Black"],
            "defendants": ["Philip", "Knight"],
            "full_text": "Joan Black sues Philip Knight for debt"
        }
        ai_case = {
            "county": "Cornwall",
            "plea": "trespass",
            "plaintiffs": ["Samuel", "Clark"],
            "defendants": ["Emily", "Ray"],
            "full_text": "Samuel Clark accuses Emily Ray of trespass"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        self.assertLess(score, 30)  # Totally different

    def test_abbreviation_county(self):
        gt_case = {
            "county": "Herts",
            "plea": "trespass",
            "plaintiffs": ["Mary", "Gates"],
            "defendants": ["Louis", "Baker"],
            "full_text": "Mary Gates accuses Louis Baker of trespass"
        }
        ai_case = {
            "county": "Hertfordshire",
            "plea": "trespass",
            "plaintiffs": ["Mary", "Gates"],
            "defendants": ["Louis", "Baker"],
            "full_text": "Mary Gates accuses Louis Baker of trespass"
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        # Because county bonus needs partial_ratio, this should get the bonus
        self.assertGreaterEqual(score, 90)
    
    def test_empty_fields(self):
        # Both AI and GT have empty plaintiffs/defendants/plea/counties
        gt_case = {
            "county": "",
            "plea": "",
            "plaintiffs": [],
            "defendants": [],
            "full_text": ""
        }
        ai_case = {
            "county": "",
            "plea": "",
            "plaintiffs": [],
            "defendants": [],
            "full_text": ""
        }
        score = self.reconciler.calculate_similarity(gt_case, ai_case)
        self.assertEqual(score, 100)

if __name__ == '__main__':
    unittest.main()

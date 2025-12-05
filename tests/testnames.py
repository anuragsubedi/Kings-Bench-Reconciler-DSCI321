
from rapidfuzz import fuzz

# This script is used to test the fuzzy matching of names
# It uses the rapidfuzz library to test the fuzzy matching of names with different algorithms

def test_names(name1, name2):
      print(f"Testing '{name1}' vs '{name2}'")
      print('ratio: ', fuzz.ratio(name1, name2))
      print('partial_ratio: ', fuzz.partial_ratio(name1, name2))
      print('token_set_ratio: ', fuzz.token_set_ratio(name1, name2))
      print('token_sort_ratio: ', fuzz.token_sort_ratio(name1, name2))
      print("----------------------------------------")


name1 = "clerk"
name2 = "cleric"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "of Tyverton"
name2 = "of Tiverton"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "Major"
name2 = "Maury"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "of Southwark"
name2 = "of Southwark, Surrey"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "Sir John"
name2 = "Sir John de la Pole"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "Isabel his wife"
name2 = "Isabella"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "Cecily his wife"
name2 = "Cecilia"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "son and heir of Robert Myrfeld"
name2 = "Robert"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "wife of William Myrfeld"
name2 = "William"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "ap levan ap Meuryk"
name2 = "ap Muryk"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "Spinelli"
name2 = "Spynell"
test_names(name1, name2)

# ---------------------------------------- #
name1 = "of Kenele"
name2 = "of Kennett"
test_names(name1, name2)

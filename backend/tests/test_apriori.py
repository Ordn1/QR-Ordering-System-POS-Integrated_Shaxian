import unittest
from types import SimpleNamespace

from app.services.apriori import _mine
from app.services.recommendation import pairings
from seeds.history import simulate
from seeds.menu import DISHES


class MiningTests(unittest.TestCase):
    def test_known_lift_and_support(self):
        _, rules = _mine([["A","B"],["A","B"],["B"],["C"],["D"]])
        self.assertEqual(len(rules), 2)
        best = rules[0]
        self.assertEqual(best["antecedents"], ["A"])
        self.assertEqual(best["consequents"], ["B"])
        self.assertAlmostEqual(best["lift"], 5/3)
        self.assertAlmostEqual(best["confidence"], 1)
        self.assertAlmostEqual(best["support"], .4)
        self.assertEqual(_mine([]), (0, []))
        self.assertEqual(_mine([["A"], ["B"]])[1], [])

    def test_demo_seed_is_reproducible(self):
        catalog = {dish.name_en: str(i) for i,dish in enumerate(DISHES)}
        baskets = simulate(catalog)
        self.assertEqual(baskets, simulate(catalog))
        self.assertNotEqual(baskets, simulate(catalog, seed=1))
        self.assertTrue(any(len(b)==1 for b in baskets))
        self.assertTrue(any(len(b)>2 for b in baskets))
        self.assertTrue(all(len(set(b))==len(b) for b in baskets))
        _, rules = _mine(baskets)
        self.assertTrue(0 < len(rules) <= 12)
        self.assertTrue(all(r["support"] >= .08 and r["lift"] >= 1.05 for r in rules))

    def test_filter_before_cap_and_all_antecedents(self):
        rules = [SimpleNamespace(antecedents=list(a), consequents=[b]) for a,b in
                 [('AB','Z'), ('A','D'), ('A','A'), ('A','B'), ('A','B'), ('A','C'),
                  ('A','E'), ('A','F'), ('A','G')]]
        self.assertEqual(pairings(rules,{'A'},set('ABCEFGZ'),{'E'}),['B','C','F'])
        self.assertEqual(pairings(rules,{'A','B'},set('Z'),set()),['Z'])
        self.assertEqual(pairings(rules,{'C'},set('Z'),set()),[])

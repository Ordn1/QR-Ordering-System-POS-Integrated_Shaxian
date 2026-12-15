import unittest

from app.services.menu import bestseller_of


class BestsellerTests(unittest.TestCase):
    def test_leader_must_outsell_every_other_dish(self):
        self.assertEqual(bestseller_of([("A", 5), ("B", 3), ("C", 3)]), "A")
        self.assertIsNone(bestseller_of([("A", 4), ("B", 4)]))
        self.assertIsNone(bestseller_of([("A", 1), ("B", 1), ("C", 1)]))

    def test_no_sales_names_no_bestseller(self):
        self.assertIsNone(bestseller_of([]))

    def test_single_dish_sold(self):
        self.assertEqual(bestseller_of([("A", 2)]), "A")


if __name__ == "__main__":
    unittest.main()

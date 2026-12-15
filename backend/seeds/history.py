"""Synthetic baskets only. This module has no database writes."""
import random

from seeds.menu import DISHES


def simulate(catalog: dict[str, str], count: int = 300, seed: int = 9947) -> list[list[str]]:
    """Map the current seed catalog's English names to installed IDs."""
    if not 1 <= count <= 100000:
        raise ValueError("Choose 1 to 100000 baskets.")
    rng = random.Random(seed)
    ids = [catalog[d.name_en] for d in DISHES if d.name_en in catalog]
    if not ids:
        return []
    pairs = [
        ("Regular Kimbap", "Tteokbokki"),
        ("Kimchi Fried Rice", "Cheesy Egg Roll"),
        ("Beef Marinated Bibimbap", "French Fries"),
    ]
    pairs = [[catalog[x], catalog[y]] for x, y in pairs if x in catalog and y in catalog]
    baskets = []
    for _ in range(count):
        draw = rng.random()
        if pairs and draw < .55:
            basket = list(rng.choice(pairs))
            if rng.random() < .30:
                basket.append(rng.choice(ids))
        elif draw < .78:
            basket = [rng.choice(ids)]
        else:
            basket = rng.sample(ids, min(len(ids), rng.randint(2, 5)))
        baskets.append(sorted(set(basket)))
    return baskets

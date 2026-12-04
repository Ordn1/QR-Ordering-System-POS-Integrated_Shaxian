"""Ramyeonbar 99's menu: 45 dishes, their prices and photos.

Names and prices follow the shop's printed menu. The menu prints no item codes and no
calories, so neither is seeded. Boneless chicken comes in Regular and Large, sold as two
items that share one photo. Dishes in NO_PHOTO show the bowl placeholder until a photo
is supplied.
"""

import re
from decimal import Decimal
from typing import NamedTuple

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category, MenuItem

CATEGORIES: tuple[tuple[str, str, str, str], ...] = (
    ("kimbap", "Kimbap", "Kimbap", "Kimbap"),
    ("snacks", "Tteokbokki and Snacks", "Tteokbokki at Meryenda", "Tteokbokki ug Meryenda"),
    ("rice", "Rice Meals", "Kanin at Ulam", "Kan-on ug Sud-an"),
    ("chicken", "Boneless Chicken", "Manok na Walang Buto", "Manok nga Walay Bukog"),
    ("sides", "Sides", "Mga Pandagdag", "Mga Dugang"),
)


class Dish(NamedTuple):
    category: str
    name_en: str
    name_fil: str
    name_bis: str
    name_ko: str | None
    description_en: str
    description_fil: str
    description_bis: str
    price: Decimal
    allergens: str | None = None
    dietary_flags: str | None = None


KIMBAP = Decimal("149.00")
SIDE = Decimal("99.00")
CHICKEN_REGULAR = Decimal("250.00")
CHICKEN_LARGE = Decimal("450.00")


def kimbap(
    name: str, korean: str, en: str, fil: str, bis: str, allergens: str, flags: str | None = None
) -> Dish:
    return Dish("kimbap", name, name, name, korean, en, fil, bis, KIMBAP, allergens, flags)


def chicken(
    flavour: str, korean: str, en: str, fil: str, bis: str, allergens: str, flags: str | None = None
) -> tuple[Dish, ...]:
    return tuple(
        Dish(
            "chicken",
            f"{flavour} Boneless Chicken ({size_en})",
            f"{flavour} Boneless Chicken ({size_fil})",
            f"{flavour} Boneless Chicken ({size_bis})",
            korean,
            en,
            fil,
            bis,
            price,
            allergens,
            flags,
        )
        for size_en, size_fil, size_bis, price in (
            ("Regular", "Regular", "Regular", CHICKEN_REGULAR),
            ("Large", "Malaki", "Dako", CHICKEN_LARGE),
        )
    )


def side(
    name_en: str,
    name_fil: str,
    name_bis: str,
    korean: str | None,
    en: str,
    fil: str,
    bis: str,
    allergens: str,
    flags: str | None = None,
) -> Dish:
    return Dish("sides", name_en, name_fil, name_bis, korean, en, fil, bis, SIDE, allergens, flags)


DISHES: tuple[Dish, ...] = (
    Dish(
        "kimbap", "Regular Kimbap", "Regular Kimbap", "Regular Kimbap", "기본김밥",
        "Rice and seaweed rolled around egg, pickled radish, carrot, spinach and beef.",
        "Kanin at seaweed na binalot sa itlog, labanos, karot, spinach at baka.",
        "Kan-on ug seaweed nga giputos sa itlog, labanos, karot, spinach ug baka.",
        Decimal("99.00"), "egg, soy, sesame",
    ),
    kimbap(
        "Tuna Mayo Kimbap", "참치마요김밥",
        "Kimbap filled with creamy tuna mayo, egg and pickled radish.",
        "Kimbap na may creamy tuna mayo, itlog at labanos.",
        "Kimbap nga naay creamy tuna mayo, itlog ug labanos.",
        "fish, egg, soy, sesame",
    ),
    kimbap(
        "Pork Cutlet Kimbap", "돈가스김밥",
        "Kimbap rolled around a crisp breaded pork cutlet.",
        "Kimbap na binalot sa malutong na pork cutlet.",
        "Kimbap nga giputos sa malutong nga pork cutlet.",
        "wheat, egg, soy, sesame",
    ),
    kimbap(
        "Fish Roe Kimbap", "날치알김밥",
        "Kimbap topped with popping flying-fish roe.",
        "Kimbap na may itlog ng isda sa ibabaw.",
        "Kimbap nga naay itlog sa isda sa ibabaw.",
        "fish, egg, soy, sesame",
    ),
    kimbap(
        "Creamy Crab Kimbap", "크래미김밥",
        "Kimbap filled with crab stick in a creamy mayo dressing.",
        "Kimbap na may crab stick sa creamy mayo.",
        "Kimbap nga naay crab stick sa creamy mayo.",
        "fish, egg, soy, sesame",
    ),
    kimbap(
        "Fried Pork Belly Kimbap", "삼겹살김밥",
        "Kimbap rolled around crisp fried pork belly.",
        "Kimbap na binalot sa malutong na pritong liempo.",
        "Kimbap nga giputos sa malutong nga prito nga liempo.",
        "egg, soy, sesame",
    ),
    kimbap(
        "Spicy Stir-Fried Pork Kimbap", "제육김밥",
        "Kimbap filled with pork stir-fried in spicy gochujang.",
        "Kimbap na may baboy na ginisa sa maanghang na gochujang.",
        "Kimbap nga naay baboy nga gigisa sa halang nga gochujang.",
        "wheat, soy, sesame", "spicy",
    ),
    kimbap(
        "Bulgogi Kimbap", "불고기김밥",
        "Kimbap filled with sweet soy-marinated beef bulgogi.",
        "Kimbap na may matamis na bulgogi na baka.",
        "Kimbap nga naay tam-is nga bulgogi nga baka.",
        "egg, soy, sesame",
    ),
    Dish(
        "snacks", "Tteokbokki", "Tteokbokki", "Tteokbokki", "떡볶이",
        "Chewy rice cakes and fish cake simmered in sweet and spicy gochujang sauce.",
        "Malambot na rice cake at fish cake sa matamis at maanghang na sarsa.",
        "Humok nga rice cake ug fish cake sa tam-is ug halang nga sarsa.",
        Decimal("110.00"), "wheat, soy, fish", "spicy",
    ),
    Dish(
        "snacks", "Cheese Tteokbokki", "Cheese Tteokbokki", "Cheese Tteokbokki", "치즈떡볶이",
        "Our tteokbokki under a blanket of melted mozzarella.",
        "Ang aming tteokbokki na may tunaw na mozzarella sa ibabaw.",
        "Among tteokbokki nga naay tunaw nga mozzarella sa ibabaw.",
        Decimal("149.00"), "wheat, soy, fish, milk", "spicy",
    ),
    Dish(
        "snacks", "Cheesy Egg Roll", "Cheesy Egg Roll", "Cheesy Egg Roll", "치즈계란말이",
        "Rolled Korean omelette with melted cheese inside.",
        "Nirolyong Korean omelette na may tunaw na keso sa loob.",
        "Gilukot nga Korean omelette nga naay tunaw nga keso sa sulod.",
        Decimal("139.00"), "egg, milk",
    ),
    Dish(
        "snacks", "Egg Roll", "Egg Roll", "Egg Roll", "계란말이",
        "Rolled Korean omelette with carrot and spring onion.",
        "Nirolyong Korean omelette na may karot at sibuyas na mura.",
        "Gilukot nga Korean omelette nga naay karot ug sibuyas dahon.",
        Decimal("99.00"), "egg",
    ),
    Dish(
        "snacks", "French Fries", "French Fries", "French Fries", "감자튀김",
        "Crisp golden potato fries.",
        "Malutong na pritong patatas.",
        "Malutong nga prito nga patatas.",
        Decimal("99.00"),
    ),
    Dish(
        "rice", "Fried Rice with Egg", "Sinangag na may Itlog", "Sinangag nga may Itlog", "계란볶음밥",
        "Korean-style fried rice topped with a sunny-side-up egg.",
        "Korean-style na sinangag na may pritong itlog sa ibabaw.",
        "Korean-style nga sinangag nga naay prito nga itlog sa ibabaw.",
        Decimal("159.00"), "egg, soy",
    ),
    Dish(
        "rice", "Kimchi Fried Rice", "Kimchi Fried Rice", "Kimchi Fried Rice", "김치볶음밥",
        "Rice fried with kimchi and pork, topped with a fried egg.",
        "Kaning sinangag sa kimchi at baboy, may pritong itlog.",
        "Kan-on nga gisangag sa kimchi ug baboy, naay prito nga itlog.",
        Decimal("159.00"), "egg, soy, fish", "spicy",
    ),
    Dish(
        "rice", "Fried Pork Cutlet", "Pritong Pork Cutlet", "Prito nga Pork Cutlet", "돈가스",
        "Breaded pork cutlet with rice, cabbage salad and tonkatsu sauce.",
        "Pork cutlet na may kanin, repolyo at tonkatsu sauce.",
        "Pork cutlet nga naay kan-on, repolyo ug tonkatsu sauce.",
        Decimal("159.00"), "wheat, egg, soy",
    ),
    Dish(
        "rice", "Fried Chicken Cutlet", "Pritong Chicken Cutlet", "Prito nga Chicken Cutlet", "치킨가스",
        "Glazed crispy chicken strips with rice and cabbage salad.",
        "Malutong na chicken strips na may kanin at repolyo.",
        "Malutong nga chicken strips nga naay kan-on ug repolyo.",
        Decimal("159.00"), "wheat, egg, soy",
    ),
    Dish(
        "rice", "Spicy Stir-Fried Pork", "Maanghang na Ginisang Baboy", "Halang nga Gigisa nga Baboy",
        "제육볶음",
        "Pork stir-fried in spicy gochujang with onion, served with rice.",
        "Baboy na ginisa sa maanghang na gochujang at sibuyas, may kanin.",
        "Baboy nga gigisa sa halang nga gochujang ug sibuyas, naay kan-on.",
        Decimal("179.00"), "wheat, soy, sesame", "spicy",
    ),
    Dish(
        "rice", "Dolsot Bibimbap", "Dolsot Bibimbap", "Dolsot Bibimbap", "돌솥비빔밥",
        "Rice, vegetables, beef and egg in a sizzling stone bowl. Mix before eating.",
        "Kanin, gulay, baka at itlog sa mainit na batong mangkok. Haluin bago kainin.",
        "Kan-on, utanon, baka ug itlog sa init nga batong panaksan. Sagola una kaon.",
        Decimal("179.00"), "egg, soy, sesame",
    ),
    Dish(
        "rice", "Omurice", "Omurice", "Omurice", "오므라이스",
        "Fried rice wrapped in a soft omelette, finished with sauce.",
        "Sinangag na binalot sa malambot na omelette, may sarsa.",
        "Sinangag nga giputos sa humok nga omelette, naay sarsa.",
        Decimal("179.00"), "egg, milk, soy",
    ),
    Dish(
        "rice", "Pork Cutlet Rice Bowl", "Pork Cutlet Rice Bowl", "Pork Cutlet Rice Bowl", "돈가스덮밥",
        "Sliced pork cutlet over rice with a sweet soy glaze.",
        "Hiniwang pork cutlet sa ibabaw ng kanin, may matamis na toyo.",
        "Hiniwa nga pork cutlet sa ibabaw sa kan-on, naay tam-is nga toyo.",
        Decimal("199.00"), "wheat, egg, soy",
    ),
    Dish(
        "rice", "Katsudon", "Katsudon", "Katsudon", "가츠동",
        "Pork cutlet simmered with egg and onion in sweet broth, over rice.",
        "Pork cutlet na niluto sa itlog at sibuyas sa matamis na sabaw, may kanin.",
        "Pork cutlet nga giluto sa itlog ug sibuyas sa tam-is nga sabaw, naay kan-on.",
        Decimal("199.00"), "wheat, egg, soy",
    ),
    Dish(
        "rice", "Fish Roe Kimchi Bibimbap", "Fish Roe Kimchi Bibimbap", "Fish Roe Kimchi Bibimbap",
        "날치알김치비빔밥",
        "Bibimbap with kimchi and popping fish roe. Mix before eating.",
        "Bibimbap na may kimchi at itlog ng isda. Haluin bago kainin.",
        "Bibimbap nga naay kimchi ug itlog sa isda. Sagola una kaon.",
        Decimal("199.00"), "fish, egg, soy, sesame", "spicy",
    ),
    Dish(
        "rice", "Beef Marinated Bibimbap", "Beef Marinated Bibimbap", "Beef Marinated Bibimbap",
        "소불고기비빔밥",
        "Bibimbap with soy-marinated beef, vegetables and egg.",
        "Bibimbap na may binabad na baka, gulay at itlog.",
        "Bibimbap nga naay gihumol nga baka, utanon ug itlog.",
        Decimal("199.00"), "egg, soy, sesame",
    ),
    Dish(
        "rice", "Spam Kimchi Rice Bowl", "Spam Kimchi Rice Bowl", "Spam Kimchi Rice Bowl", "스팸김치덮밥",
        "Seared Spam and stir-fried kimchi over rice with a fried egg.",
        "Pritong Spam at ginisang kimchi sa kanin, may pritong itlog.",
        "Prito nga Spam ug gigisa nga kimchi sa kan-on, naay prito nga itlog.",
        Decimal("199.00"), "egg, soy, fish", "spicy",
    ),
    Dish(
        "rice", "Cheese Rice", "Cheese Rice", "Cheese Rice", "치즈밥",
        "Seasoned rice baked under melted mozzarella.",
        "Tinimplahang kanin na may tunaw na mozzarella sa ibabaw.",
        "Tinimplahan nga kan-on nga naay tunaw nga mozzarella sa ibabaw.",
        Decimal("199.00"), "milk, soy",
    ),
    *chicken(
        "Honey Butter", "허니버터 순살치킨",
        "Boneless fried chicken in a sweet honey butter glaze.",
        "Manok na walang buto sa matamis na honey butter glaze.",
        "Manok nga walay bukog sa tam-is nga honey butter glaze.",
        "wheat, milk",
    ),
    *chicken(
        "Original", "후라이드 순살치킨",
        "Boneless Korean fried chicken, double-fried for crunch.",
        "Korean fried chicken na walang buto, dalawang beses piniritong malutong.",
        "Korean fried chicken nga walay bukog, kaduha giprito para malutong.",
        "wheat",
    ),
    *chicken(
        "Barbeque", "바베큐 순살치킨",
        "Boneless fried chicken in a smoky barbeque sauce.",
        "Manok na walang buto sa mausok na barbeque sauce.",
        "Manok nga walay bukog sa barbeque sauce.",
        "wheat, soy",
    ),
    *chicken(
        "Spicy Yangyum", "양념 순살치킨",
        "Boneless fried chicken in sweet and spicy yangnyeom sauce.",
        "Manok na walang buto sa matamis at maanghang na yangnyeom sauce.",
        "Manok nga walay bukog sa tam-is ug halang nga yangnyeom sauce.",
        "wheat, soy, sesame", "spicy",
    ),
    *chicken(
        "Bulgogi", "불고기 순살치킨",
        "Boneless fried chicken in a sweet soy bulgogi glaze.",
        "Manok na walang buto sa matamis na bulgogi glaze.",
        "Manok nga walay bukog sa tam-is nga bulgogi glaze.",
        "wheat, soy, sesame",
    ),
    Dish(
        "sides", "Plain Rice", "Kanin", "Kan-on", "공기밥",
        "A bowl of steamed white rice.",
        "Isang mangkok ng puting kanin.",
        "Usa ka panaksan nga puti nga kan-on.",
        Decimal("30.00"),
    ),
    side(
        "Shanghai Lumpia", "Lumpiang Shanghai", "Lumpiang Shanghai", None,
        "Crisp spring rolls filled with seasoned pork.",
        "Malutong na lumpia na may timplahang baboy.",
        "Malutong nga lumpia nga naay tinimplahang baboy.",
        "wheat, soy",
    ),
    side(
        "Kimari", "Kimari", "Kimari", "김말이",
        "Seaweed rolls stuffed with glass noodles, battered and fried. Good dipped in tteokbokki sauce.",
        "Seaweed na may glass noodles, piniritong malutong. Masarap isawsaw sa tteokbokki.",
        "Seaweed nga naay glass noodles, giprito. Lami isawsaw sa tteokbokki.",
        "wheat, soy",
    ),
    side(
        "Fried Shrimp Siomai", "Pritong Shrimp Siomai", "Prito nga Shrimp Siomai", None,
        "Shrimp siomai fried until golden.",
        "Shrimp siomai na piniritong ginintuan.",
        "Shrimp siomai nga giprito hangtod bulawanon.",
        "wheat, shellfish, soy",
    ),
    side(
        "Crispy Onion Ring", "Crispy Onion Ring", "Crispy Onion Ring", "어니언링",
        "Battered onion rings fried crisp.",
        "Malutong na pritong onion rings.",
        "Malutong nga prito nga onion rings.",
        "wheat, milk",
    ),
    side(
        "Pepper Fried Dynamite", "Pepper Fried Dynamite", "Pepper Fried Dynamite", None,
        "Long green chilies stuffed with cheese, wrapped and fried.",
        "Siling haba na may keso, binalot at piniprito.",
        "Sili nga taas nga naay keso, giputos ug giprito.",
        "wheat, milk", "spicy",
    ),
    side(
        "Fried Crab Stick", "Pritong Crab Stick", "Prito nga Crab Stick", "게맛살튀김",
        "Battered crab sticks fried golden.",
        "Crab stick na piniritong ginintuan.",
        "Crab stick nga giprito hangtod bulawanon.",
        "wheat, fish, egg",
    ),
    side(
        "Calamari", "Calamari", "Calamari", "오징어튀김",
        "Battered squid rings fried crisp.",
        "Malutong na pritong pusit.",
        "Malutong nga prito nga nukos.",
        "wheat, shellfish",
    ),
    side(
        "Cheesy Stick", "Cheesy Stick", "Cheesy Stick", "치즈스틱",
        "Breaded mozzarella sticks fried until the cheese stretches.",
        "Mozzarella sticks na piniritong malutong.",
        "Mozzarella sticks nga giprito hangtod malutong.",
        "wheat, milk, egg",
    ),
)

FEATURED: frozenset[str] = frozenset(
    {"Tteokbokki", "Bulgogi Kimbap", "Honey Butter Boneless Chicken (Regular)"}
)

HOT: frozenset[str] = frozenset(
    {
        "Tteokbokki",
        "Cheese Tteokbokki",
        "Fried Rice with Egg",
        "Kimchi Fried Rice",
        "Spicy Stir-Fried Pork",
        "Dolsot Bibimbap",
        "Omurice",
        "Pork Cutlet Rice Bowl",
        "Katsudon",
        "Fish Roe Kimchi Bibimbap",
        "Beef Marinated Bibimbap",
        "Spam Kimchi Rice Bowl",
        "Cheese Rice",
        "Plain Rice",
    }
)

NO_PHOTO: frozenset[str] = frozenset(
    {
        "Egg Roll",
        "Plain Rice",
        "Shanghai Lumpia",
        "Kimari",
        "Fried Shrimp Siomai",
        "Crispy Onion Ring",
        "Pepper Fried Dynamite",
        "Fried Crab Stick",
        "Calamari",
        "Cheesy Stick",
    }
)

SIZE_SUFFIX = re.compile(r" \((Regular|Large)\)$")


def image_for(dish: Dish) -> str | None:
    """Photo filename in frontend/public/menu: the English name in snake_case, without its size."""
    if dish.name_en in NO_PHOTO:
        return None
    base = SIZE_SUFFIX.sub("", dish.name_en)
    stem = "".join(ch if ch.isalnum() else "_" for ch in base.lower())
    return "_".join(part for part in stem.split("_") if part) + ".webp"


async def seed_menu(session: AsyncSession) -> dict[str, MenuItem]:
    categories: dict[str, Category] = {}
    for order, (key, name_en, name_fil, name_bis) in enumerate(CATEGORIES, start=1):
        category = Category(
            name_en=name_en,
            name_fil=name_fil,
            name_bis=name_bis,
            display_order=order,
        )
        session.add(category)
        categories[key] = category
    await session.flush()

    items: dict[str, MenuItem] = {}
    for dish in DISHES:
        item = MenuItem(
            cat_id=categories[dish.category].cat_id,
            name_en=dish.name_en,
            name_fil=dish.name_fil,
            name_bis=dish.name_bis,
            name_ko=dish.name_ko,
            description_en=dish.description_en,
            description_fil=dish.description_fil,
            description_bis=dish.description_bis,
            price=dish.price,
            allergens=dish.allergens,
            dietary_flags=dish.dietary_flags,
            image_filename=image_for(dish),
            is_featured=dish.name_en in FEATURED,
            is_hot=dish.name_en in HOT,
        )
        session.add(item)
        items[dish.name_en] = item
    await session.flush()

    return items

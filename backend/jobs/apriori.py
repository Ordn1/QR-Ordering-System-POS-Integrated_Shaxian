"""Run with python -m jobs.apriori [--demo --count 300 --seed 9947]."""
import argparse
import asyncio

from app.database import SessionFactory, engine
from app.services.apriori import generate


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true")
    parser.add_argument("--count", type=int)
    parser.add_argument("--seed", type=int)
    args = parser.parse_args()
    async with SessionFactory() as db:
        print((await generate(db, **vars(args)))[0])
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())

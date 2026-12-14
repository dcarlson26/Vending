
import requests
import time
import os
import argparse
import psycopg

from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
}

parser = argparse.ArgumentParser()

parser.add_argument(
    "--only-cards",
    action="store_true",
    help="Only include products that are cards"
)

args = parser.parse_args()


def get_extended_value(product, key_name):
    for item in product.get("extendedData", []):
        if item.get("name") == key_name:
            return item.get("value")
    return None


def save_price_history(price_rows):
    database_url = os.environ.get("NEON_DATABASE_URL")

    if not database_url:
        raise RuntimeError(
            "NEON_DATABASE_URL is missing. "
            "Add it as a GitHub Actions secret."
        )

    if not price_rows:
        raise RuntimeError(
            "No price history records were collected. "
            "Refusing to save an empty snapshot."
        )

    sql = """
        INSERT INTO price_history (
            product_id,
            subtype_name,
            price_date,
            market_price
        )
        VALUES (%s, %s, %s, %s)
        ON CONFLICT (product_id, subtype_name, price_date)
        DO UPDATE SET
            market_price = EXCLUDED.market_price,
            recorded_at = NOW()
    """

    with psycopg.connect(database_url) as conn:
        with conn.cursor() as cur:
            cur.executemany(sql, price_rows)

    print(f"Saved {len(price_rows)} price history records.")


pokemon_category = "3"
version = str(int(time.time()))

now = datetime.now(ZoneInfo("America/Chicago"))

# Use one consistent UTC date for the entire snapshot.
snapshot_date = now.date()

# Record historical prices only on Sundays.
record_price_history = now.weekday() == 6

price_history = {}

print(f"Local date/time: {now}")
print(f"Recording price history: {record_price_history}")

with open("frontend/data.txt", "w", encoding="utf-8") as file:
    file.write(f"#version={version}\n")

    # Fetch all groups.
    r = requests.get(
        f"https://tcgcsv.com/tcgplayer/{pokemon_category}/groups",
        headers=headers,
        timeout=60
    )
    r.raise_for_status()

    all_groups = r.json().get("results", [])

    if not all_groups:
        raise RuntimeError("TCGCSV returned no groups.")

    for group in all_groups:

        group_id = group["groupId"]
        group_name = group["name"]

        # SW+SH onwards, plus the two existing exceptions.
        if (
            group_id < 2545
            and group_id not in (1729, 1465)
        ):
            continue

        print(f"Processing {group_name} ({group_id})")

        # Fetch products for this group.
        r = requests.get(
            f"https://tcgcsv.com/tcgplayer/{pokemon_category}/{group_id}/products",
            headers=headers,
            timeout=60
        )
        r.raise_for_status()

        products = r.json().get("results", [])

        name_lookup = defaultdict(list)
        img_lookup = defaultdict(list)
        rarity_lookup = {}
        card_number_lookup = {}
        allowed_product_ids = set()

        for product in products:
            product_id = product["productId"]

            name_lookup[product_id].append(product["name"])
            img_lookup[product_id].append(product["imageUrl"])

            if args.only_cards:
                rarity = get_extended_value(product, "Rarity")
                card_number = get_extended_value(product, "Number")

                rarity_lookup[product_id] = rarity
                card_number_lookup[product_id] = card_number

                if rarity is None or card_number is None:
                    continue

            allowed_product_ids.add(product_id)

        # Fetch prices for this group.
        r = requests.get(
            f"https://tcgcsv.com/tcgplayer/{pokemon_category}/{group_id}/prices",
            headers=headers,
            timeout=60
        )
        r.raise_for_status()

        prices = r.json().get("results", [])

        for p in prices:
            product_id = p["productId"]

            # Skip products excluded by the card filter.
            if product_id not in allowed_product_ids:
                continue

            names = name_lookup.get(product_id, ["Unknown"])
            urls = img_lookup.get(product_id, ["Unknown"])

            rarity = rarity_lookup.get(product_id)
            card_number = card_number_lookup.get(product_id)

            name_str = ", ".join(names)
            image_url = ", ".join(urls)

            subtype_name = p.get("subTypeName") or "Unknown"
            market_price = p.get("marketPrice")

            # Preserve the existing data.txt format.
            file.write(
                f"{name_str}|{subtype_name}|{market_price}|"
                f"{image_url}|{card_number}|{rarity}|"
                f"{group_name}|{product_id}\n"
            )

            # Collect history only when explicitly requested.
            if record_price_history:
                if market_price is None:
                    continue

                try:
                    market_price = Decimal(str(market_price))
                except (InvalidOperation, ValueError):
                    print(
                        f"Skipping invalid price for product {product_id}: "
                        f"{market_price}"
                    )
                    continue

                history_key = (product_id, subtype_name)

                price_history[history_key] = (
                    product_id,
                    subtype_name,
                    snapshot_date,
                    market_price
                )

# Save history only after every group has downloaded successfully.
if record_price_history:
    try:
        save_price_history(list(price_history.values()))
    except Exception as e:
        print(f"WARNING: Failed to save price history: {e}")
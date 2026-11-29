"""Generate a reproducible fictional Brazilian marketplace and publish it separately."""

import argparse
import heapq
import math
import random
from collections import Counter
from datetime import date, datetime, time, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from app.database import ROOT, engine
from app.datasets.load import DatasetRows, publish
from app.datasets.registry import OLIST_CAPABILITIES
from app.ingestion.profile import SourceError

START = date(2019, 1, 1)
END = date(2026, 11, 30)
MODEL_VERSION = 1
CATEGORIES = (
    ("electronics", "Electronics", 305, 22),
    ("home_living", "Home & living", 139, 16),
    ("beauty", "Beauty", 59, 13),
    ("fashion", "Fashion", 115, 12),
    ("sports", "Sports", 149, 7),
    ("books", "Books", 48, 5),
    ("groceries", "Groceries", 34, 5),
    ("pet_care", "Pet care", 69, 5),
    ("toys", "Toys", 93, 4),
    ("automotive", "Automotive", 149, 4),
    ("office", "Office", 84, 4),
    ("garden", "Garden", 105, 3),
)
CITIES = (
    ("São Paulo", "SP", "01001", -23.5505, -46.6333, 33),
    ("Rio de Janeiro", "RJ", "20010", -22.9068, -43.1729, 16),
    ("Belo Horizonte", "MG", "30130", -19.9167, -43.9345, 12),
    ("Curitiba", "PR", "80010", -25.4290, -49.2671, 8),
    ("Porto Alegre", "RS", "90010", -30.0346, -51.2177, 7),
    ("Salvador", "BA", "40020", -12.9777, -38.5016, 6),
    ("Brasília", "DF", "70040", -15.7939, -47.8828, 5),
    ("Recife", "PE", "50010", -8.0476, -34.8770, 5),
    ("Fortaleza", "CE", "60010", -3.7319, -38.5267, 4),
    ("Manaus", "AM", "69005", -3.1190, -60.0217, 2),
    ("Goiânia", "GO", "74003", -16.6869, -49.2648, 4),
    ("Florianópolis", "SC", "88010", -27.5949, -48.5482, 4),
)
CHANNELS = ("organic_search", "paid_search", "social", "marketplace", "referral", "direct", "email")
CHANNEL_WEIGHTS = (26, 21, 15, 15, 8, 12, 3)
TABLES = [
    "categories",
    "customers",
    "sellers",
    "products",
    "orders",
    "order_items",
    "order_payments",
    "order_reviews",
    "geolocation",
    "order_refunds",
]


def identifier(kind: int, index: int) -> str:
    return f"{kind:02x}{index:030x}"


def pesos(cents: int) -> str:
    return f"{cents // 100}.{cents % 100:02d}"


def promotion(day: date) -> float:
    november_end = date(day.year, 11, 30)
    black_friday = november_end - timedelta(days=(november_end.weekday() - 4) % 7)
    from_black_friday = (day - black_friday).days
    if from_black_friday == 0:
        return 3.4
    if -7 <= from_black_friday <= 3:
        return 1.8
    if (day.month, day.day) in {(3, 15), (9, 9), (10, 12), (11, 11)}:
        return 1.9
    if day.month == 5 and 5 <= day.day <= 14 and day.weekday() >= 4:
        return 1.4
    return 1.0


def daily_orders(rng: random.Random, volume: int) -> list[tuple[date, int]]:
    span = (END - START).days + 1
    days = [START + timedelta(days=index) for index in range(span)]
    weights = [
        (1.0 + 1.45 * index / span)
        * (0.93 if day.weekday() >= 5 else 1.0)
        * (1.25 if day.month in (11, 12) else 0.9 if day.month in (1, 2) else 1.0)
        * promotion(day)
        * (1 + 0.07 * math.sin(index / 27))
        for index, day in enumerate(days)
    ]
    counts = Counter(rng.choices(days, weights, k=volume - 2))
    counts[START] += 1
    counts[END] += 1
    return sorted(counts.items())


def allocate_sellers(rng: random.Random, rows: DatasetRows) -> list[tuple[str, str]]:
    sellers = []
    for i, (city, state, zipcode, *_coords) in enumerate(
        rng.choices(
            CITIES,
            [item[-1] for item in CITIES],
            k=215,
        )
    ):
        seller = identifier(2, i)
        rows.add("sellers", (seller, zipcode, city, state))
        sellers.append((seller, state))
    return sellers


def build_catalog(rng: random.Random, rows: DatasetRows) -> dict[str, list[tuple]]:
    sellers = allocate_sellers(rng, rows)
    catalog = {}
    for category, title, median, _weight in CATEGORIES:
        rows.add("categories", (category, title))
        products = []
        for i in range(128):
            product = identifier(3, len(catalog) * 128 + i)
            price = max(900, min(790000, round(rng.lognormvariate(math.log(median * 100), 0.60))))
            cost = round(price * rng.uniform(0.44, 0.80))
            weight = min(25000, max(40, round(rng.lognormvariate(6.5, 0.85))))
            rows.add(
                "products",
                (
                    product,
                    category,
                    None,
                    None,
                    rng.randint(1, 7),
                    weight,
                    rng.randint(9, 60),
                    rng.randint(4, 30),
                    rng.randint(8, 49),
                ),
            )
            products.append((product, price, cost, rng.choice(sellers)))
        catalog[category] = products
    for city, state, zipcode, latitude, longitude, _weight in CITIES:
        rows.add("geolocation", (zipcode, latitude, longitude, city, state))
    return catalog


def make_items(
    rng: random.Random,
    catalog: dict,
    rows: DatasetRows,
    order: str,
    purchased: datetime,
    shipping: datetime,
    status: str,
    destination: str,
    surge: float,
    delivered: datetime | None,
    cutoff: datetime,
) -> int:
    line_count = rng.choices((1, 2, 3, 4), (76, 18, 5, 1))[0]
    category = rng.choices(CATEGORIES, [item[-1] for item in CATEGORIES])[0][0]
    total = 0
    for line in range(1, line_count + 1):
        if line > 1 and rng.random() < 0.32:
            category = rng.choices(CATEGORIES, [item[-1] for item in CATEGORIES])[0][0]
        # Squaring the draw gives a long tail while keeping all products reachable.
        product, list_price, unit_cost, (seller, origin) = catalog[category][
            int(rng.random() ** 2 * 128)
        ]
        quantity = rng.choices((1, 2, 3, 4), (90, 7, 2, 1))[0]
        adjusted_price = round(list_price * (1 + 0.028 * (purchased.year - START.year)))
        discount = 0
        if rng.random() < (0.72 if surge > 1.2 else 0.24):
            discount = round(adjusted_price * rng.uniform(0.06, 0.36 if surge > 1.2 else 0.20))
        price = (adjusted_price - discount) * quantity
        freight = (
            0
            if price > 22500 and rng.random() < 0.63
            else rng.randint(600, 1900) + (rng.randint(420, 1100) if origin != destination else 0)
        )
        rows.add(
            "order_items",
            (
                order,
                line,
                product,
                seller,
                shipping,
                pesos(price),
                pesos(freight),
                quantity,
                pesos(unit_cost * quantity),
                pesos(discount * quantity),
            ),
        )
        total += price + freight
        if status == "delivered" and rng.random() < 0.047:
            refund_at = delivered + timedelta(days=rng.randint(1, 24))
            if refund_at <= cutoff:
                full = rng.random() < 0.78
                amount = price if full else round(price * rng.uniform(0.15, 0.60))
                rows.add(
                    "order_refunds",
                    (
                        order,
                        line,
                        refund_at,
                        pesos(amount),
                        rng.choice(("customer_return", "damaged_item", "service_credit")),
                    ),
                )
    return total


def write_payment(rng: random.Random, rows: DatasetRows, order: str, amount: int, year: int):
    methods = ("credit_card", "boleto", "debit_card", "pix")
    method = rng.choices(methods, (65, 25, 10, 0) if year < 2021 else (54, 11, 8, 27))[0]
    installments = (
        rng.choice((1, 1, 2, 3, 6, 10)) if method == "credit_card" and amount > 9000 else 1
    )
    voucher = (
        rng.randint(450, min(amount - 1, 3700)) if amount > 2000 and rng.random() < 0.064 else 0
    )
    rows.add("order_payments", (order, 1, method, installments, pesos(amount - voucher)))
    if voucher:
        rows.add("order_payments", (order, 2, "voucher", 1, pesos(voucher)))


def generate(directory: Path, volume: int, seed: int) -> tuple[DatasetRows, dict]:
    if not 2 <= volume <= 2_000_000:
        raise SourceError("Order volume must be between 2 and 2,000,000.")
    rng = random.Random(seed)
    statuses = Counter()
    buyers = 0
    due = []
    last_seen = {}
    repeat_purchases = 0
    number = 0
    cutoff = datetime.combine(END, time.max)
    with DatasetRows(directory, TABLES) as rows:
        catalog = build_catalog(rng, rows)
        for day, count in daily_orders(rng, volume):
            surge = promotion(day)
            clock = datetime.combine(day, time())
            for seconds in sorted(rng.randrange(6 * 3600, 86400) for _ in range(count)):
                number += 1
                purchased = clock + timedelta(seconds=seconds)
                order = identifier(1, number)
                if due and due[0][0] <= day and rng.random() < 0.37:
                    _, buyer, city_info, visits = heapq.heappop(due)
                    repeat_purchases += 1
                    channel = rng.choices(CHANNELS, (11, 8, 10, 7, 6, 42, 16))[0]
                else:
                    buyers += 1
                    buyer, visits = buyers, 0
                    city_info = rng.choices(CITIES, [item[-1] for item in CITIES])[0]
                    city, state, zipcode, *_coords = city_info
                    rows.add(
                        "customers",
                        (identifier(4, buyer), identifier(5, buyer), zipcode, city, state),
                    )
                    channel = rng.choices(CHANNELS, CHANNEL_WEIGHTS)[0]
                state = city_info[1]
                last_seen[buyer] = day
                revisit_probability = 0.44 if visits == 0 else 0.64 - 0.04 * min(visits, 7)
                if rng.random() < revisit_probability:
                    lapse = rng.random() < 0.19
                    delay = round(rng.lognormvariate(5.3 if lapse else 3.7, 0.66))
                    heapq.heappush(
                        due,
                        (
                            day + timedelta(days=max(2, min(delay, 900))),
                            buyer,
                            city_info,
                            visits + 1,
                        ),
                    )

                approved = purchased + timedelta(minutes=rng.randint(2, 240))
                shipping = purchased + timedelta(days=rng.randint(1, 3))
                distant = state in {"AM", "CE", "PE", "BA"}
                target_days = rng.randint(5, 11) + (4 if distant else 0)
                promised = clock + timedelta(days=target_days)
                delay_days = (
                    rng.randint(1, 9)
                    if rng.random() < (0.18 if surge > 1.4 else 0.08)
                    else -rng.randint(0, 4)
                )
                delivered = shipping + timedelta(
                    days=max(1, target_days + delay_days - (shipping.date() - day).days)
                )
                disposition = rng.random()
                if disposition < 0.034:
                    status, approved, carrier, delivered = "canceled", None, None, None
                elif disposition < 0.049:
                    status, carrier, delivered = "unavailable", None, None
                elif delivered > cutoff:
                    status = "shipped" if shipping <= cutoff else "processing"
                    carrier, delivered = (shipping if shipping <= cutoff else None), None
                else:
                    status, carrier = "delivered", shipping
                if approved and approved > cutoff:
                    approved = None
                statuses[status] += 1
                rows.add(
                    "orders",
                    (
                        order,
                        identifier(4, buyer),
                        status,
                        purchased,
                        approved,
                        carrier,
                        delivered,
                        promised,
                        channel,
                    ),
                )
                amount = make_items(
                    rng,
                    catalog,
                    rows,
                    order,
                    purchased,
                    shipping,
                    status,
                    state,
                    surge,
                    delivered,
                    cutoff,
                )
                if status not in {"canceled", "unavailable"}:
                    write_payment(rng, rows, order, amount, day.year)
                if delivered and rng.random() < 0.49:
                    review_at = delivered + timedelta(days=rng.randint(1, 12))
                    if review_at <= cutoff:
                        late = delivered.date() > promised.date()
                        score = rng.choices(
                            (1, 2, 3, 4, 5), (15, 12, 22, 28, 23) if late else (3, 4, 9, 25, 59)
                        )[0]
                        rows.add(
                            "order_reviews",
                            (identifier(6, number), order, score, None, None, delivered, review_at),
                        )
    notes = {
        "distinct_customers": buyers,
        "repeat_orders": repeat_purchases,
        "inactive_buyers_90_days": sum((END - last).days >= 90 for last in last_seen.values()),
        "simulated_order_refunds": rows.counts["order_refunds"],
    }
    profile = rows.profile({"start": START.isoformat(), "end": END.isoformat()}, statuses, notes)
    return rows, profile


def publish_simulation(
    volume: int, seed: int, dataset_id: str, database=engine, progress=print, *, cloud_demo=False
):
    metadata = {"seed": seed, "generator_version": MODEL_VERSION, "order_target": volume}
    name = "Modern E-Commerce" if dataset_id == "modern" else f"Modern E-Commerce · {dataset_id}"
    if cloud_demo:
        name += " · Cloud demo"
        metadata["cloud_demo"] = True
    entry = {
        "id": dataset_id,
        "name": name,
        "kind": "synthetic",
        "provenance": "synthetic",
        "currency": "BRL",
        "source": (
            "CommerceIQ seeded transaction simulator, reduced for the hosted demo"
            if cloud_demo
            else "CommerceIQ seeded transaction simulator"
        ),
        "metadata": metadata,
        "capabilities": dict.fromkeys(OLIST_CAPABILITIES, True),
    }
    workspace = ROOT / ".runtime"
    workspace.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="simulation-", dir=workspace) as directory:
        rows, profile = generate(Path(directory), volume, seed)
        return publish(rows, profile, entry=entry, database=database, progress=progress)


def main():
    import re

    from app.datasets.registry import DATASET_PATTERN
    from app.datasets.warm import warm

    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--orders", type=int, default=500000)
    cli.add_argument("--seed", type=int, default=20261128)
    cli.add_argument("--dataset-id", default="modern")
    args = cli.parse_args()
    if not re.fullmatch(DATASET_PATTERN, args.dataset_id) or args.dataset_id == "olist":
        cli.error("Choose an unused lowercase dataset ID such as modern or modern-test.")
    try:
        created = publish_simulation(args.orders, args.seed, args.dataset_id)
    except SourceError as exc:
        cli.exit(1, f"{exc}\n")
    print("Synthetic dataset ready." if created else "That exact simulation is already available.")
    warm(args.dataset_id, ("dashboard",))


if __name__ == "__main__":
    main()

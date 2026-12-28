# backend/database.py

# database.py

import sqlite3
from pathlib import Path
from datetime import date
import psycopg
from psycopg.rows import dict_row
import os
from .models import Direction
from .models import cardCondition

DATABASE_URL = os.environ["DATABASE_URL"]
DB_PATH = Path(__file__).parent / "pokemon.db"

def get_connection():
    return psycopg.connect(
    DATABASE_URL,
    row_factory=dict_row
)

def initialize_database():
    conn = get_connection()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS cards
        (
            card_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

            product_id INTEGER NOT NULL,

            condition TEXT,

            date_added TEXT NOT NULL,

            in_stock BOOLEAN NOT NULL DEFAULT TRUE,

            notes TEXT
        );

        CREATE TABLE IF NOT EXISTS transactions
        (
            transaction_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

            transaction_type TEXT NOT NULL,

            transaction_date TEXT NOT NULL,

            cash_received REAL DEFAULT 0,

            cash_paid REAL DEFAULT 0,

            notes TEXT
        );

        CREATE TABLE IF NOT EXISTS transaction_items
        (
            transaction_item_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

            transaction_id INTEGER NOT NULL,

            card_id INTEGER,

            product_id INTEGER NOT NULL,

            direction TEXT NOT NULL,

            value REAL NOT NULL,

            market_value REAL NOT NULL,

            FOREIGN KEY(transaction_id)
                REFERENCES transactions(transaction_id),

            FOREIGN KEY(card_id)
                REFERENCES cards(card_id)
        );
    """)

    conn.commit()
    conn.close()

def create_card(
    product_id,
    condition,
    notes=None,
    conn=None,
):
    date_added = date.today().isoformat()

    owns_connection = conn is None

    if owns_connection:
        conn = get_connection()

    cursor = conn.execute(
        """
        INSERT INTO cards
        (
            product_id,
            condition,
            date_added,
            notes
        )
        VALUES (%s, %s, %s, %s)
        RETURNING card_id
        """,
        (
            product_id,
            condition,
            date_added,
            notes,
        ),
    )

    card_id = cursor.fetchone()["card_id"]

    if owns_connection:
        conn.commit()
        conn.close()

    return card_id

def create_transaction(
    transaction_type,
    transaction_date,
    cash_received=0,
    cash_paid=0,
    notes=None,
    conn=None,
):
    owns_connection = conn is None

    if owns_connection:
        conn = get_connection()

    cursor = conn.execute(
        """
        INSERT INTO transactions
        (
            transaction_type,
            transaction_date,
            cash_received,
            cash_paid,
            notes
        )
        VALUES (%s, %s, %s, %s, %s)
        RETURNING transaction_id
        """,
        (
            transaction_type,
            transaction_date,
            cash_received,
            cash_paid,
            notes,
        ),
    )

    transaction_id = cursor.fetchone()["transaction_id"]

    if owns_connection:
        conn.commit()
        conn.close()

    return transaction_id

def add_transaction_item(
    transaction_id,
    card_id,
    product_id,
    direction,
    value,
    market_value,
    conn=None,
):
    owns_connection = conn is None

    if owns_connection:
        conn = get_connection()

    conn.execute(
        """
        INSERT INTO transaction_items
        (
            transaction_id,
            card_id,
            product_id,
            direction,
            value,
            market_value
        )
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            transaction_id,
            card_id,
            product_id,
            direction,
            value,
            market_value
        ),
    )

    if owns_connection:
        conn.commit()
        conn.close()


def save_transaction(transaction):
    conn = get_connection()
    from datetime import date
    from fastapi import HTTPException

    if len(transaction.items) == 0:
        raise HTTPException(
            status_code=400,
            detail="Transaction must contain at least one card."
        )

    if transaction.transaction_date is None:
        transaction.transaction_date = date.today().isoformat()

    try:
        conn.execute("BEGIN")

        transaction_id = create_transaction(
            transaction.transaction_type,
            transaction.transaction_date,
            transaction.cash_received,
            transaction.cash_paid,
            transaction.notes,
            conn
        )

        for item in transaction.items:

            if item.direction == Direction.IN:

                card_id = create_card(
                    item.product_id,
                    item.condition,
                    item.notes,
                    conn
                )

            else:

                card_id = get_oldest_in_stock_card(
                    item.product_id,
                    conn
                )

                if card_id is not None:
                    mark_card_out_of_stock(
                        card_id,
                        conn
                    )

                else:
                    # Card wasn't in tracked inventory.
                    # Create a historical card record with $0 acquisition cost.

                    card_id = create_card(
                        item.product_id,
                        cardCondition.NM,
                        "auto-created via sale",
                        conn
                    )

                    # Record the acquisition at $0.
                    add_transaction_item(
                        transaction_id,
                        card_id,
                        item.product_id,
                        Direction.IN,
                        0,
                        item.market_value,
                        conn
                    )

                    mark_card_out_of_stock(
                        card_id,
                        conn
                    )

            # Record the actual transaction item.
            add_transaction_item(
                transaction_id,
                card_id,
                item.product_id,
                item.direction,
                item.value,
                item.market_value,
                conn
            )

        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


def get_cards():
    conn = get_connection()
    rows = conn.execute("""
        SELECT
            card_id,
            product_id,
            condition,
            notes
        FROM cards
        ORDER BY card_id DESC;
     """).fetchall()
    conn.close()
    return rows

def get_inventory_values():
    conn = get_connection()
    rows = conn.execute("""
        SELECT
            c.card_id,
            c.product_id,
            c.condition,
            c.date_added,

            ti.value,
            ti.direction,
            ti.market_value,

            t.transaction_type,
            t.transaction_date,
            t.cash_received,
            t.cash_paid

        FROM cards c

        JOIN transaction_items ti
            ON ti.card_id = c.card_id

        JOIN transactions t
            ON t.transaction_id = ti.transaction_id

        WHERE c.in_stock = TRUE

        ORDER BY t.transaction_date DESC;
    """).fetchall()
    conn.close()

    return rows

def get_transactions_by_date(start_date,end_date):
    conn = get_connection()
    try:
        rows = conn.execute("""
            SELECT
                t.transaction_id,
                t.transaction_type,
                t.transaction_date,
                t.cash_received,
                t.cash_paid,
                t.notes,

                ti.direction,
                ti.value,
                ti.market_value,

                c.card_id,
                c.product_id,
                c.condition,

                (
                    SELECT acquisition_ti.value
                    FROM transaction_items acquisition_ti
                    JOIN transactions acquisition_t
                        ON acquisition_t.transaction_id = acquisition_ti.transaction_id
                    WHERE acquisition_ti.card_id = c.card_id
                        AND acquisition_ti.direction = 'IN'
                    ORDER BY acquisition_t.transaction_date ASC,
                            acquisition_t.transaction_id ASC
                    LIMIT 1
                ) AS acquisition_value

            FROM transactions t

            JOIN transaction_items ti
                ON t.transaction_id = ti.transaction_id

            JOIN cards c
                ON ti.card_id = c.card_id

            WHERE t.transaction_date BETWEEN %s AND %s

            ORDER BY t.transaction_date DESC,
                    t.transaction_id DESC
            """,
            (start_date, end_date)
        ).fetchall()
        transactions = {}

        for row in rows:
            transaction_id = row["transaction_id"]

            if transaction_id not in transactions:
                transactions[transaction_id] = {
                    "transaction_id": transaction_id,
                    "transaction_type": row["transaction_type"],
                    "transaction_date": row["transaction_date"],
                    "cash_received": row["cash_received"],
                    "cash_paid": row["cash_paid"],
                    "notes": row["notes"],
                    "items": []
                }

            transactions[transaction_id]["items"].append({
                "card_id": row["card_id"],
                "product_id": row["product_id"],
                "condition": row["condition"],
                "direction": row["direction"],
                "value": row["value"],
                "market_value": row["market_value"],
                "acquisition_value": row["acquisition_value"]
            })

        return list(transactions.values())

    finally:
        conn.close()

def get_oldest_in_stock_card(product_id, conn):
    row = conn.execute(
        """
        SELECT
            card_id
        FROM cards
        WHERE product_id = %s
          AND in_stock = TRUE
        ORDER BY date_added ASC,
                 card_id ASC
        LIMIT 1
        """,
        (
            product_id,
        )
    ).fetchone()

    if row is None:
        return None

    return row["card_id"]

def mark_card_out_of_stock(card_id, conn):
    conn.execute(
        """
        UPDATE cards
        SET in_stock = FALSE
        WHERE card_id = %s
        """,
        (card_id,)
    )

def get_public_inventory():
    conn = get_connection()

    rows = conn.execute("""
        SELECT
            product_id,
            COUNT(*) AS quantity
        FROM cards
        WHERE in_stock = TRUE
        GROUP BY product_id
        ORDER BY product_id;
    """).fetchall()

    conn.close()

    return [dict(row) for row in rows]



def get_sell_planner_cards():
    conn = get_connection()
    try:
        rows = conn.execute("""
            SELECT
                c.card_id,
                c.product_id,
                c.condition,

                (
                    SELECT ti.value
                    FROM transaction_items ti
                    JOIN transactions t
                        ON t.transaction_id = ti.transaction_id
                    WHERE ti.card_id = c.card_id
                        AND ti.direction = 'IN'
                    ORDER BY t.transaction_date ASC,
                             t.transaction_id ASC
                    LIMIT 1
                ) AS acquisition_value,

                (
                    SELECT t.transaction_date
                    FROM transaction_items ti
                    JOIN transactions t
                        ON t.transaction_id = ti.transaction_id
                    WHERE ti.card_id = c.card_id
                        AND ti.direction = 'IN'
                    ORDER BY t.transaction_date ASC,
                             t.transaction_id ASC
                    LIMIT 1
                ) AS acquisition_date,

                EXISTS (
                    SELECT 1
                    FROM transaction_items ti
                    WHERE ti.card_id = c.card_id
                        AND ti.direction = 'IN'
                ) AS has_acquisition_record

            FROM cards c

            WHERE c.in_stock = TRUE

            ORDER BY c.product_id, c.card_id
        """).fetchall()

        return [
            {
                "card_id": row["card_id"],
                "product_id": row["product_id"],
                "condition": row["condition"],
                "acquisition_value": (
                    float(row["acquisition_value"])
                    if row["acquisition_value"] is not None
                    else None
                ),
                "acquisition_date": (
                    str(row["acquisition_date"])
                    if row["acquisition_date"] is not None
                    else None
                ),
                "has_acquisition_record": row["has_acquisition_record"]
            }
            for row in rows
        ]

    finally:
        conn.close()

        
def get_card_price_history(product_id, subtype_name):
    conn = get_connection()

    try:
        rows = conn.execute("""
            SELECT
                price_date,
                market_price
            FROM price_history
            WHERE product_id = %s
              AND subtype_name = %s
            ORDER BY price_date ASC
        """, (product_id, subtype_name)).fetchall()

        return [
            {
                "price_date": row["price_date"].isoformat(),
                "market_price": float(row["market_price"])
            }
            for row in rows
        ]

    finally:
        conn.close()
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from backend.database import initialize_database
from backend.models import Transaction
from backend.database import save_transaction
from backend.database import get_cards
from backend.database import get_inventory_values
from backend.database import get_transactions_by_date
from backend.database import get_public_inventory
from backend.database import get_sell_planner_cards
from backend.database import get_card_price_history
from fastapi.staticfiles import StaticFiles

initialize_database()
app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
@app.post("/api/transactions")
def save(transaction: Transaction):

    save_transaction(transaction)

    return {"success": True}

@app.get("/api/cards")
def get_cards_endpoint():
    return get_cards()

@app.get("/api/inventory")
def inventory():
    return get_inventory_values()

@app.get("/api/public_inventory")
def public_inventory():
    return get_public_inventory()

@app.get("/api/transactions")
def get_transactions(
    start_date: str,
    end_date: str
):
    return get_transactions_by_date(start_date, end_date)

@app.get("/api/sell_planner")
def sell_planner():
    return get_sell_planner_cards()


@app.get("/api/price_history")
def price_history(
    product_id: int,
    subtype_name: str
):
    return get_card_price_history(product_id, subtype_name)

frontend_dir = Path(__file__).parent.parent / "frontend"

app.mount(
    "/",
    StaticFiles(
        directory=Path(__file__).resolve().parent.parent / "frontend",
        html=True
    ),
    name="frontend"
)
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.models.product import Product

INITIAL_SAMPLE_PRODUCTS: list[dict] = [
    # Chocolates
    {"name": "Dairy Milk Silk 60g", "category": "Chocolates", "barcode": "890123400101", "purchase_price": 62.0, "selling_price": 80.0, "stock": 28, "low_stock_threshold": 8},
    {"name": "KitKat 4-Finger 37g", "category": "Chocolates", "barcode": "890123400102", "purchase_price": 22.0, "selling_price": 30.0, "stock": 35, "low_stock_threshold": 10},
    {"name": "5 Star Chocolate 40g", "category": "Chocolates", "barcode": "890123400103", "purchase_price": 15.0, "selling_price": 20.0, "stock": 6, "low_stock_threshold": 8},
    {"name": "Ferrero Rocher 4pc", "category": "Chocolates", "barcode": "890123400104", "purchase_price": 135.0, "selling_price": 175.0, "stock": 12, "low_stock_threshold": 4},
    # Beverages
    {"name": "Coca-Cola 750ml", "category": "Beverages", "barcode": "890123400201", "purchase_price": 32.0, "selling_price": 45.0, "stock": 42, "low_stock_threshold": 12},
    {"name": "Tropicana Orange Juice 1L", "category": "Beverages", "barcode": "890123400202", "purchase_price": 88.0, "selling_price": 115.0, "stock": 14, "low_stock_threshold": 6},
    {"name": "Bisleri Mineral Water 1L", "category": "Beverages", "barcode": "890123400203", "purchase_price": 13.0, "selling_price": 20.0, "stock": 60, "low_stock_threshold": 15},
    {"name": "Red Bull Energy Drink 250ml", "category": "Beverages", "barcode": "890123400204", "purchase_price": 96.0, "selling_price": 125.0, "stock": 5, "low_stock_threshold": 8},
    {"name": "Nescafe Classic Jar 50g", "category": "Beverages", "barcode": "890123400205", "purchase_price": 145.0, "selling_price": 180.0, "stock": 16, "low_stock_threshold": 5},
    # Snacks
    {"name": "Lay's Classic Salted 50g", "category": "Snacks", "barcode": "890123400301", "purchase_price": 15.0, "selling_price": 20.0, "stock": 48, "low_stock_threshold": 12},
    {"name": "Kurkure Masala Munch 75g", "category": "Snacks", "barcode": "890123400302", "purchase_price": 15.5, "selling_price": 20.0, "stock": 30, "low_stock_threshold": 10},
    {"name": "Haldiram's Aloo Bhujia 200g", "category": "Snacks", "barcode": "890123400303", "purchase_price": 44.0, "selling_price": 58.0, "stock": 19, "low_stock_threshold": 6},
    {"name": "Parle-G Gold Biscuits 100g", "category": "Snacks", "barcode": "890123400304", "purchase_price": 11.0, "selling_price": 15.0, "stock": 50, "low_stock_threshold": 15},
    {"name": "Oreo Vanilla Creme 120g", "category": "Snacks", "barcode": "890123400305", "purchase_price": 26.0, "selling_price": 35.0, "stock": 4, "low_stock_threshold": 8},
    # Groceries
    {"name": "Aashirvaad Atta 5kg", "category": "Groceries", "barcode": "890123400401", "purchase_price": 225.0, "selling_price": 270.0, "stock": 15, "low_stock_threshold": 5},
    {"name": "Tata Salt Iodized 1kg", "category": "Groceries", "barcode": "890123400402", "purchase_price": 21.0, "selling_price": 28.0, "stock": 34, "low_stock_threshold": 10},
    {"name": "Fortune Sunflower Oil 1L", "category": "Groceries", "barcode": "890123400403", "purchase_price": 122.0, "selling_price": 148.0, "stock": 20, "low_stock_threshold": 6},
    {"name": "India Gate Basmati Rice 1kg", "category": "Groceries", "barcode": "890123400404", "purchase_price": 98.0, "selling_price": 125.0, "stock": 18, "low_stock_threshold": 5},
    {"name": "Amul Taaza Toned Milk 1L", "category": "Groceries", "barcode": "890123400405", "purchase_price": 58.0, "selling_price": 68.0, "stock": 3, "low_stock_threshold": 6},
    # Stationery
    {"name": "Classmate Spiral Notebook A4", "category": "Stationery", "barcode": "890123400501", "purchase_price": 68.0, "selling_price": 95.0, "stock": 24, "low_stock_threshold": 6},
    {"name": "Reynolds Ballpoint Pen Pack (10)", "category": "Stationery", "barcode": "890123400502", "purchase_price": 72.0, "selling_price": 100.0, "stock": 15, "low_stock_threshold": 5},
    {"name": "Fevicol MR Craft Glue 100g", "category": "Stationery", "barcode": "890123400503", "purchase_price": 32.0, "selling_price": 45.0, "stock": 11, "low_stock_threshold": 4},
    # General Store
    {"name": "Colgate Strong Teeth 200g", "category": "General Store", "barcode": "890123400601", "purchase_price": 88.0, "selling_price": 115.0, "stock": 22, "low_stock_threshold": 6},
    {"name": "Dettol Antiseptic Liquid 250ml", "category": "General Store", "barcode": "890123400602", "purchase_price": 105.0, "selling_price": 135.0, "stock": 9, "low_stock_threshold": 4},
    {"name": "Duracell AA Batteries (Pack of 4)", "category": "General Store", "barcode": "890123400603", "purchase_price": 120.0, "selling_price": 160.0, "stock": 0, "low_stock_threshold": 5},
]


def seed_products_if_empty(db: Session) -> int:
    """Seed initial demo retail products only when the products table is empty."""
    existing_count = db.scalar(select(func.count(Product.id))) or 0
    if existing_count > 0:
        return 0

    db.add_all(Product(**item) for item in INITIAL_SAMPLE_PRODUCTS)
    db.commit()
    return len(INITIAL_SAMPLE_PRODUCTS)

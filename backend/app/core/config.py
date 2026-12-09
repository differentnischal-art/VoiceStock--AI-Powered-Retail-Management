from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    app_name: str = "Samita Retail API"
    database_url: str = "sqlite:///../../data/retail.db"

settings = Settings()

import re
from sqlalchemy.orm import Session
from app.repositories.product_repository import ProductRepository
from app.schemas.transaction import VoiceParseResponse

_ADD_VERBS = ("add", "buy", "give", "get", "pack", "bill")
_REMOVE_VERBS = ("remove", "delete", "drop", "cancel")
_FILLER_WORDS = {"me", "please", "pls", "of", "the", "a", "an", "to", "cart", "for"}
_NUMBER_WORDS = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
}


class VoiceService:
    """Parses voice billing transcripts into structured cart intent + matching DB products."""

    def __init__(self, db: Session) -> None:
        self.product_repo = ProductRepository(db)

    def parse_command(self, text: str) -> VoiceParseResponse:
        cleaned = re.sub(r"[^\w\s]", " ", text.lower()).strip()
        tokens = [t for t in cleaned.split() if t]

        action = "unknown"
        quantity = 1
        query_tokens: list[str] = []

        for idx, token in enumerate(tokens):
            if idx == 0 and token in _ADD_VERBS:
                action = "add"
                continue
            if idx == 0 and token in _REMOVE_VERBS:
                action = "remove"
                continue
            if token in _FILLER_WORDS:
                continue
            if token.isdigit():
                quantity = max(1, int(token))
                continue
            if token in _NUMBER_WORDS:
                quantity = _NUMBER_WORDS[token]
                continue
            query_tokens.append(token)

        if action == "unknown" and query_tokens:
            action = "add"

        query = " ".join(query_tokens).strip()
        matches = self.product_repo.list_products(search=query) if query else []

        # Handle plural search words like "chocolates" -> "chocolate" if no exact substring hit
        if not matches and query.endswith("s") and len(query) > 3:
            singular = query[:-1]
            matches = self.product_repo.list_products(search=singular)
            if matches:
                query = singular

        return VoiceParseResponse(
            action=action,  # type: ignore[arg-type]
            quantity=quantity,
            query=query,
            matches=matches,
        )

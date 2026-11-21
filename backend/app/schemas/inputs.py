from datetime import datetime
from typing import Annotated, List, Optional, Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Category = Literal["Books", "Electronics", "Furniture", "Clothing", "Sports", "Appliances", "Kitchen & Dining", "Home & Dorm", "Bags & Accessories", "Shoes", "Bikes & Scooters", "Stationery & Supplies", "Musical Instruments", "Games & Hobbies", "Beauty & Personal Care", "Other"]
Condition = Literal["New", "Like new", "Good", "Fair"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class EmailInput(Input):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def lowercase(cls, value):
        return value.lower()


class Register(EmailInput):
    username: str = Field(min_length=3, max_length=30, pattern=r"^[a-z0-9_]+$")
    display_name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=10, max_length=128)


class Login(EmailInput):
    password: str = Field(min_length=1, max_length=128)


class TokenInput(Input):
    token: str = Field(min_length=20, max_length=200)


class Reset(TokenInput):
    password: str = Field(min_length=10, max_length=128)


class Contact(Input):
    contact_method: str = Field(min_length=1, max_length=40)
    contact_value: str = Field(min_length=1, max_length=254)


class ProfileEdit(Contact):
    display_name: str = Field(min_length=1, max_length=80)
    bio: str = Field(default="", max_length=500)
    avatar_image_id: Optional[str] = Field(default=None, max_length=36)

    @field_validator("display_name", "bio")
    @classmethod
    def readable_text(cls, value):
        # Unicode names and punctuation are welcome; invisible control characters are not.
        import unicodedata
        if any(unicodedata.category(char).startswith("C") and char not in "\n\t" for char in value):
            raise ValueError("Use readable text without control characters.")
        return value


class ItemDetails(Input):
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=10, max_length=5000)
    category: Category
    condition: Condition


class EstimateRequest(ItemDetails):
    reference_price: Optional[int] = Field(default=None, ge=0, le=100000000, strict=True)
    reference_note: Optional[str] = Field(default=None, max_length=100)
    listing_id: Optional[str] = Field(default=None, max_length=36)


class ListingInput(ItemDetails, Contact):
    show_estimate: bool = False
    pickup_note: str = Field(min_length=1, max_length=500)
    kind: Literal["negotiable", "auction"]
    price: int = Field(ge=0, le=100000000, strict=True)
    minimum_increment: Optional[int] = Field(default=None, gt=0, le=100000000, strict=True)
    ends_at: Optional[datetime] = None
    image_ids: List[str] = Field(default_factory=list, max_length=8)
    estimate_id: Optional[str] = None

    @model_validator(mode="after")
    def terms(self):
        if self.kind == "auction" and (not self.minimum_increment or not self.ends_at):
            raise ValueError("Auctions require a positive increment and deadline.")
        if self.ends_at and self.ends_at.tzinfo is None:
            raise ValueError("Include a timezone in the auction deadline.")
        if self.kind == "negotiable":
            self.minimum_increment = None
            self.ends_at = None
        if len(set(self.image_ids)) != len(self.image_ids):
            raise ValueError("Each photo can only be attached once.")
        return self


class BidInput(Input):
    amount: int = Field(ge=0, le=100000000, strict=True)


class Selection(Input):
    request_id: Optional[str] = Field(default=None, min_length=1, max_length=36)
    username: Optional[str] = Field(default=None, min_length=3, max_length=30)
    price: Optional[int] = Field(default=None, ge=0, le=100000000, strict=True)


class TransactionAction(Input):
    action: Literal["accept", "decline", "cancel", "confirm"]


class ReviewInput(Input):
    rating: int = Field(ge=1, le=5, strict=True)
    body: str = Field(default="", max_length=2000)


class WantedInput(Contact):
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=10, max_length=5000)
    category: Category
    budget: Optional[int] = Field(default=None, ge=0, le=100000000, strict=True)
    status: Literal["open", "closed"] = "open"
    image_ids: List[str] = Field(default_factory=list, max_length=8)

    @field_validator("image_ids")
    @classmethod
    def distinct_images(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("Each photo can only be attached once.")
        return value


class EstimateResult(Input):
    confidence: Literal["low", "medium", "high"]
    factors: List[Annotated[str, Field(min_length=1, max_length=100)]] = Field(max_length=3)
    low: int = Field(ge=0, le=100000000, strict=True)
    high: int = Field(ge=0, le=100000000, strict=True)
    explanation: str = Field(min_length=1, max_length=1000)

    @model_validator(mode="after")
    def ordered(self):
        if self.high < self.low:
            raise ValueError("Estimate upper bound must not be below lower bound.")
        return self

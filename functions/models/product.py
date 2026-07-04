from typing import TypedDict


class ProductVariant(TypedDict):
    sku: str
    size: str
    color: str
    stock: int
    reserved: int


class Product(TypedDict):
    id: str
    name: str
    slug: str
    description: str
    category: str
    price: int
    weight_grams: int
    variants: list[ProductVariant]
    images: list[str]
    isActive: bool
    soldCount: int


class ProductCosts(TypedDict):
    base_hpp: int
    updatedAt: object
    updatedBy: str


def available_stock(variant: ProductVariant) -> int:
    return variant['stock'] - variant['reserved']

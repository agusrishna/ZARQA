from typing import Literal, TypedDict

PaymentStatus = Literal['pending', 'cod', 'paid', 'expired', 'failed', 'refunded']
ShippingStatus = Literal[
    'pending', 'ready_to_ship', 'picked_up', 'in_transit', 'delivered', 'cancelled'
]
OrderStatus = Literal[
    'awaiting_payment', 'paid', 'processing', 'shipped', 'completed', 'cancelled'
]


class OrderItem(TypedDict):
    productId: str
    sku: str
    name: str
    size: str
    color: str
    quantity: int
    price_at_purchase: int
    image: str


class OrderAddress(TypedDict):
    province: str
    city: str
    district: str
    district_id: str
    postalCode: str
    detail: str


class OrderFinancials(TypedDict, total=False):
    subtotal: int
    shipping_fee: int
    discount: int
    cod_fee: int
    total: int


class OrderShipping(TypedDict, total=False):
    courier: str
    courier_service: str
    biteship_order_id: str
    waybill_number: str
    status: ShippingStatus
    customer_name: str
    phone: str
    address: OrderAddress


class OrderPayment(TypedDict, total=False):
    method: Literal['midtrans', 'cod']
    transaction_id: str
    snap_token: str
    status: PaymentStatus
    paid_at: object


class Order(TypedDict):
    id: str
    userId: str
    items: list[OrderItem]
    productIds: list[str]
    financials: OrderFinancials
    shipping: OrderShipping
    payment: OrderPayment
    status: OrderStatus
    reservation_expires_at: object


class OrderInternalFinancials(TypedDict):
    hpp_at_purchase_total: int
    net_profit: int
    item_costs: list[dict]

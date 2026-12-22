"""What payment.status means for shipping.

`cod` is an accepted cash-on-delivery order: its stock is sold and it ships like
a paid one, but no money has come in. Delivery turns it into `paid`.
"""
SHIPPABLE = ('paid', 'cod')


def is_cod(order):
    return (order.get('payment') or {}).get('method') == 'cod'


def can_ship(order):
    return (order.get('payment') or {}).get('status') in SHIPPABLE and order.get('status') != 'cancelled'

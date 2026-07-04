export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  image: string;
  price: number;
  size: string;
  color: string;
  quantity: number;
  selected: boolean;
}

export interface Cart {
  items: CartItem[];
  updatedAt: number;
}

export interface Review {
  id: string;
  userId: string;
  userName: string;
  orderId: string;
  rating: 1 | 2 | 3 | 4 | 5;
  text: string;
  photos?: string[];
  createdAt: number;
}

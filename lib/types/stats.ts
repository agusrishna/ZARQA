export interface DailyStats {
  date: string;
  gmv: number;
  orders_count: number;
  items_sold: number;
  updatedAt: number;
}

export interface DailyStatsFinancials {
  date: string;
  net_profit: number;
  total_hpp: number;
  updatedAt: number;
}

export type UserRole = 'owner' | 'operations' | 'warehouse_manager' | 'warehouse_staff'
  | 'customer_support' | 'catalog_manager' | 'marketing' | 'finance' | 'returns_manager';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  role?: UserRole | 'customer';
  roles?: UserRole[];
  addresses: Array<{
    id: string;
    label: string;
    recipientName: string;
    phone: string;
    province: string;
    city: string;
    district: string;
    district_id: string;
    postalCode: string;
    detail: string;
    // Set by the buyer for on-demand couriers.
    latitude?: number;
    longitude?: number;
    isDefault: boolean;
  }>;
  createdAt: number;
  updatedAt: number;
}

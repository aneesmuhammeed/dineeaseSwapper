export type MealCategory = 'BREAKFAST' | 'LUNCH' | 'DINNER';
export type RequestMealCategory = 'LUNCH' | 'DINNER';

export interface DineEasOrder {
  orderId: string;
  orderPlaced: string;
  orderDelivery: string;
  productName: string;
  rawCategory: string;
  category: MealCategory;
  price: string;
  qty: number;
  orderStatus: string;
  paymentStatus: string;
}

export interface SessionUser {
  userId: number;
  username: string;
  dineeasCookie: string;
}

export interface CancelledMealRecord {
  id: number;
  order_id: string;
  product_name: string;
  category: MealCategory;
  delivery_date: string;
  offered_by_user_id: number;
  offered_by_username: string;
  status: 'AVAILABLE' | 'MATCHED' | 'WITHDRAWN';
  created_at: string;
}

export interface FoodRequestRecord {
  id: number;
  meal_type: RequestMealCategory;
  delivery_date: string;
  requested_by_user_id: number;
  requested_by_username: string;
  status: 'WAITING' | 'MATCHED' | 'CANCELLED';
  created_at: string;
}

export interface MealMatchRecord {
  id: number;
  order_id: string;
  cancelled_meal_id: number;
  food_request_id: number;
  product_name: string;
  category: MealCategory;
  delivery_date: string;
  canceller_user_id: number;
  canceller_username: string;
  requestor_user_id: number;
  requestor_username: string;
  matched_at: string;
}

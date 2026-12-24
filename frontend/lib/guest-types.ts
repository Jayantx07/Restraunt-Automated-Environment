import type { CartPricingSummary } from "@/backend/domain/offers";
import type {
  DerivedTableStatusResult,
  GuestOrderStatus,
  OrderRoundStatus,
  ServiceMode,
  TableState,
} from "@/backend/domain/table-state";

export interface DishVariant {
  name_en: string;
  name_hi?: string | null;
  price_paise: number;
}

export interface MenuCategoryDTO {
  id: string;
  name_en: string;
  name_hi: string | null;
  sort_order: number;
}

export interface MenuItemDTO {
  id: string;
  category_id: string;
  veg: boolean;
  name_en: string;
  name_hi: string | null;
  subtitle_en: string | null;
  subtitle_hi: string | null;
  description: string | null;
  photo_url: string | null;
  tags: string[];
  spice_level: "mild" | "medium" | "spicy" | null;
  serves: number | null;
  is_signature: boolean;
  variants: DishVariant[];
  price_paise: number;
  prep_time_minutes: number;
  sort_order: number;
}

export interface AddonOptionDTO {
  id: string;
  category_id: string | null;
  name_en: string;
  name_hi: string | null;
  price_paise: number;
}

export interface OfferBannerDTO {
  id: string;
  name: string;
  type: "free_item_when_buy_x" | "percent_off_item_or_category";
  trigger_menu_item_id: string | null;
  trigger_category_id: string | null;
  buy_qty: number | null;
  free_menu_item_id: string | null;
  free_qty: number | null;
  target_menu_item_id: string | null;
  target_category_id: string | null;
  percent_off: number | null;
}

export interface OrderItemDTO {
  id: string;
  round_id: string;
  menu_item_id: string;
  name_snapshot: string;
  price_paise_snapshot: number;
  addons_paise_snapshot: number;
  addons_snapshot: Array<{ id: string; name: string; price_paise: number }>;
  qty: number;
  variant: string | null;
  quick_requests: string[];
  notes: string | null;
  added_by: "guest" | "waiter";
  added_by_name?: string | null;
  guest_name: string | null;
  created_at: string;
}

export interface OrderRoundDTO {
  id: string;
  round_no: number;
  status: OrderRoundStatus;
  created_at: string;
  confirmed_at: string | null;
  served_at: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  cancelled_by?: string | null;
  items: OrderItemDTO[];
}

export interface GuestKitchenQueueDTO {
  estimatedMinutes: number | null;
  aheadOrdersCount: number;
  uniqueDishesCount: number;
}

export interface GuestTableBootstrap {
  restaurant: {
    id: string;
    slug: string;
    name: string;
    city: string;
  };
  settings: {
    google_review_url: string;
    scan_timeout_minutes: number;
    alert_escalation_minutes: number;
    require_table_pin: boolean;
    service_mode: ServiceMode;
    kitchen_queue_eta_enabled: boolean;
  };
  table: {
    id: string;
    table_number: number;
    label: string;
  };
  session: {
    id: string;
    state: TableState;
    started_at: string;
  };
  guestStatus: GuestOrderStatus;
  derivedStatus: DerivedTableStatusResult;
  kitchenQueue: GuestKitchenQueueDTO | null;
  latestCancelledRound: {
    round_no: number;
    cancel_reason: string | null;
    cancelled_by: string | null;
    cancelled_at: string | null;
  } | null;
  categories: MenuCategoryDTO[];
  menuItems: MenuItemDTO[];
  addons: AddonOptionDTO[];
  offers: OfferBannerDTO[];
  rounds: OrderRoundDTO[];
  pricing: CartPricingSummary;
  hasRated: boolean;
  realtimeToken: string;
  realtimeGuestChannel?: string;
}

export type GuestLiveStateDTO = Omit<
  GuestTableBootstrap,
  "categories" | "menuItems" | "addons" | "offers"
> & {
  lite: true;
};

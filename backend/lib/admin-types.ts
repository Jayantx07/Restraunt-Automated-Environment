import type { TableState, ServiceMode } from "@/backend/domain/table-state";
import type { AlertType } from "@/backend/domain/alerts";
import type { KitchenDishBatch } from "@/backend/domain/kitchen-queue";
import type { KitchenMode } from "@/backend/domain/schemas";
import type { DishVariant } from "@/frontend/lib/guest-types";

export interface AdminCategoryDTO {
  id: string;
  name_en: string;
  name_hi: string | null;
  sort_order: number;
  active: boolean;
}

export interface AdminMenuItemDTO {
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
  available: boolean;
  sort_order: number;
}

export interface AdminAddonDTO {
  id: string;
  category_id: string | null;
  name_en: string;
  name_hi: string | null;
  price_paise: number;
  active: boolean;
}

export interface AdminOfferDTO {
  id: string;
  name: string;
  banner_text: string | null;
  type: "free_item_when_buy_x" | "percent_off_item_or_category";
  active: boolean;
  start_at: string;
  end_at: string;
  trigger_menu_item_id: string | null;
  trigger_category_id: string | null;
  buy_qty: number | null;
  free_menu_item_id: string | null;
  free_qty: number | null;
  target_menu_item_id: string | null;
  target_category_id: string | null;
  percent_off: number | null;
}

export interface AdminTableBoardDTO {
  id: string;
  table_number: number;
  label: string;
  qr_token: string;
  active: boolean;
  session_id: string | null;
  state: TableState;
  serving_waiter_name: string | null;
  started_at: string | null;
  open_alert_count: number;
  has_escalated_alert: boolean;
}

export interface AdminOpenAlertDTO {
  id: string;
  table_id: string;
  table_number: number;
  table_label: string;
  type: AlertType;
  claimed_by_name: string | null;
  escalated: boolean;
  created_at: string;
}

export interface AdminAuditLogDTO {
  id: string;
  session_id: string | null;
  actor_type: "guest" | "waiter" | "admin" | "system";
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  is_removal: boolean;
}

export interface AdminStaffDTO {
  id: string;
  name: string;
  role: "waiter" | "admin";
  email: string | null;
  active: boolean;
  has_pin: boolean;
  created_at: string;
}

export interface AdminTodayStatsDTO {
  totalSalesPaise: number;
  paidTablesCount: number;
  totalOrders: number;
  topDishes: Array<{
    menuItemId: string;
    name: string;
    qty: number;
    revenuePaise: number;
  }>;
  offersUsed: Array<{
    offerId: string;
    offerName: string;
    timesApplied: number;
    totalDiscountPaise: number;
  }>;
  averageRating: number | null;
  ratingCount: number;
}

export interface AdminKitchenItemDTO {
  id: string;
  name_snapshot: string;
  qty: number;
  variant: string | null;
  notes: string | null;
  veg: boolean;
  added_by: "guest" | "waiter";
  staff_name: string | null;
}

export interface AdminKitchenRoundDTO {
  id: string;
  round_no: number;
  status: "pending" | "confirmed" | "served" | "cancelled";
  created_at: string;
  confirmed_at: string | null;
  waiter_name: string | null;
  items: AdminKitchenItemDTO[];
}

export interface AdminKitchenTableDTO {
  table_id: string;
  table_number: number;
  table_label: string;
  session_id: string;
  table_state: TableState;
  waiter_name: string | null;
  rounds: AdminKitchenRoundDTO[];
}

export interface AdminDashboardBootstrap {
  admin: {
    staffId: string;
    name: string;
    email: string;
  };
  restaurant: {
    id: string;
    slug: string;
    name: string;
    city: string;
    logo_url: string | null;
  };
  settings: {
    scan_timeout_minutes: number;
    alert_escalation_minutes: number;
    google_review_url: string;
    require_table_pin: boolean;
    kitchen_mode: KitchenMode;
    service_mode: ServiceMode;
    kitchen_queue_eta_enabled: boolean;
  };
  categories: AdminCategoryDTO[];
  menuItems: AdminMenuItemDTO[];
  addons: AdminAddonDTO[];
  offers: AdminOfferDTO[];
  tables: AdminTableBoardDTO[];
  kitchenOrders: AdminKitchenTableDTO[];
  kitchenBatches: KitchenDishBatch[];
  openAlerts: AdminOpenAlertDTO[];
  auditLogs: AdminAuditLogDTO[];
  staff: AdminStaffDTO[];
  today: AdminTodayStatsDTO;
  realtimeStaffChannel?: string;
  lite?: boolean;
}

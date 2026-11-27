import type {
  CardSettlementRow,
  CollectionInput,
  Customer,
  CustomerPlan,
  FinancialEntry,
  InstallmentRow,
  RefundInput,
} from "@/lib/collections";
import type {
  CouponSetting,
  LocalSettings,
  PurchaseStatus,
} from "@/lib/contracts";
import type { PriceList } from "@/lib/price-lists";
import type { toCombo } from "@/lib/repositories/combos-repository";
import type { HistoryEvent } from "@/lib/repositories/history-repository";
import type { ApiProduct } from "@/lib/repositories/products-repository";
import type { ApiSale } from "@/lib/repositories/sales-repository";
import type { PurchaseFinance, SupplierPayable } from "@/lib/supplier-credit";

export type DemoProduct = Omit<ApiProduct, "category" | "supplier"> & {
  categoryId: string;
  supplierId: string | null;
  paidQty: number;
  creditQty: number;
};
export type DemoCombo = Parameters<typeof toCombo>[0];
export type DemoCoupon = Omit<CouponSetting, "discountAmount"> & {
  discountAmountCents: number | null;
};
export type DemoSupplier = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  lastPurchase: string | null;
  active: boolean;
  notes: string | null;
};
export type DemoSale = ApiSale & {
  deliveredAt?: string;
  costAmountCents: number;
  allowNegativeStock?: boolean;
  operationId?: string;
};
export type DemoPurchase = Partial<PurchaseFinance> & {
  id: string;
  supplierId: string;
  supplier: { id: string; name: string };
  date: string;
  status: PurchaseStatus;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    name: string;
    qty: number;
    unitCostAmountCents: number;
    lineTotalAmountCents: number;
  }>;
  totalAmountCents: number;
  cancelReason: string | null;
  cancelledAt: string | null;
  operationId?: string;
};
export type DemoMovement = {
  id: string;
  date: string;
  productId: string;
  productName: string;
  type: "Venta" | "Compra" | "Ajuste" | "Reverso" | "Clasificacion";
  qty: number;
  sourceType: string;
  sourceId: string;
  note: string | null;
  reversalOf: string | null;
  canReverse: boolean;
};
export type DemoEvent = Omit<HistoryEvent, "amount"> & { amountCents?: number };
export type DemoCollection = FinancialEntry & {
  customerId: string;
  operationId: string;
  allocations: CollectionInput["allocations"];
  cashReceivedAmountCents?: number;
  changeAmountCents?: number;
};
export type DemoRefund = FinancialEntry & RefundInput;

export type DemoData = {
  settings: LocalSettings;
  products: DemoProduct[];
  combos: DemoCombo[];
  suppliers: DemoSupplier[];
  coupons: DemoCoupon[];
  priceLists: PriceList[];
  customers: Customer[];
  sales: DemoSale[];
  purchases: DemoPurchase[];
  movements: DemoMovement[];
  history: DemoEvent[];
  payables: SupplierPayable[];
  plans: Array<CustomerPlan & { customerId: string }>;
  installments: InstallmentRow[];
  collections: DemoCollection[];
  settlements: CardSettlementRow[];
  refunds: DemoRefund[];
  saleSequence: number;
};

export type DemoRequest = {
  method: string;
  path: string[];
  query: URLSearchParams;
  input: unknown;
};

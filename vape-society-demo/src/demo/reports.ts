import { formatDateInputAR, formatTimeAR } from "@/lib/formatters";
import type { ReportProductConsumptionItem } from "@/lib/repositories/reports-repository";
import type { ProfitGrouping } from "@/lib/repositories/profit-reports-repository";
import { stockRows } from "./inventory";
import type { DemoData, DemoRequest, DemoSale } from "./model";
import {
  calendarDate,
  demoDate,
  demoDateLabel,
  DemoError,
  shiftDay,
  sum,
} from "./shared";

const dayMs = 86_400_000;
const hourMs = 3_600_000;

type Range = { from: string; to: string };
type Bucket = Range & { label: string; fullLabel: string };

function matchesRange(date: string, range: Range) {
  return date >= range.from && date < range.to;
}

function rangeFromQuery(query: URLSearchParams): Range {
  const range = query.get("range");
  const today = formatDateInputAR();
  const days =
    range === "30d" ? 29 : range === "90d" ? 89 : range === "year" ? 364 : null;
  return {
    from:
      query.get("from") ??
      (days === null ? "" : demoDate(shiftDay(today, -days), "00:00")),
    to:
      query.get("to") ??
      (days === null ? "9999" : demoDate(shiftDay(today, 1), "00:00")),
  };
}

function salesBuckets(query: URLSearchParams, today: string): Bucket[] {
  const period = query.get("period") ?? "hour";
  if (period === "hour" && !query.has("from")) {
    const start = Date.parse(demoDate(today, "00:00"));
    return Array.from({ length: 24 }, (_, index) => {
      const time = `${String(index).padStart(2, "0")}:00`;
      return {
        label: time,
        fullLabel: time,
        from: new Date(start + index * hourMs).toISOString(),
        to: new Date(start + (index + 1) * hourMs).toISOString(),
      };
    });
  }
  const custom = query.has("from") && query.has("to");
  const dayCount =
    period === "week"
      ? 7
      : period === "90d"
        ? 90
        : period === "year"
          ? 365
          : 30;
  const from = custom
    ? Date.parse(query.get("from")!)
    : Date.parse(demoDate(shiftDay(today, 1 - dayCount), "00:00"));
  const to = custom
    ? Date.parse(query.get("to")!)
    : Date.parse(demoDate(shiftDay(today, 1), "00:00"));
  const stepDays = custom
    ? Math.max(1, Math.ceil((to - from) / (30 * dayMs)))
    : period === "90d"
      ? 7
      : period === "year"
        ? 31
        : period === "month" && !query.has("units")
          ? 3
          : 1;
  const step = stepDays * dayMs;
  return Array.from({ length: Math.ceil((to - from) / step) }, (_, index) => {
    const start = new Date(from + index * step).toISOString();
    const end = new Date(Math.min(to, from + (index + 1) * step)).toISOString();
    const firstDay = calendarDate(start);
    const lastDay = calendarDate(new Date(Date.parse(end) - 1).toISOString());
    const label = demoDateLabel(firstDay, { day: "numeric", month: "short" });
    const fullLabel =
      firstDay === lastDay
        ? label
        : `${label} al ${demoDateLabel(lastDay, { day: "numeric", month: "short" })}`;
    return { label, fullLabel, from: start, to: end };
  });
}

function profitSummary(sales: DemoSale[]) {
  const revenueAmountCents = sum(sales, (sale) => sale.totalAmountCents);
  const costAmountCents = sum(sales, (sale) => sale.costAmountCents);
  return {
    salesCount: sales.length,
    missingCostSalesCount: 0,
    revenueAmountCents,
    costAmountCents,
    profitAmountCents: revenueAmountCents - costAmountCents,
  };
}

export function deliveredSales(data: DemoData) {
  return data.sales.filter(
    (sale) => sale.status === "Confirmada" && sale.deliveredAt,
  );
}

function profitBuckets(
  sales: DemoSale[],
  range: Range,
  groupBy: ProfitGrouping,
) {
  const dates = new Map<string, { endDay: string; sales: DemoSale[] }>();
  for (const sale of sales) {
    const day = calendarDate(sale.deliveredAt!);
    const month = day.slice(0, 7);
    const nextMonth = new Date(
      Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 1),
    )
      .toISOString()
      .slice(0, 10);
    const start =
      groupBy === "month"
        ? `${month}-01`
        : groupBy === "tenDays"
          ? `${month}-${day.slice(8) > "20" ? "21" : day.slice(8) > "10" ? "11" : "01"}`
          : day;
    const endDay =
      groupBy === "month"
        ? nextMonth
        : groupBy === "tenDays"
          ? start.endsWith("-21")
            ? nextMonth
            : shiftDay(start, 10)
          : shiftDay(day, 1);
    const bucket = dates.get(start) ?? { endDay, sales: [] };
    bucket.sales.push(sale);
    dates.set(start, bucket);
  }
  return [...dates]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, bucket]) => {
      const start = demoDate(day, "00:00");
      const end = demoDate(bucket.endDay, "00:00");
      const from = range.from > start ? range.from : start;
      const to = range.to < end ? range.to : end;
      const label =
        groupBy === "month"
          ? demoDateLabel(day, { month: "long", year: "numeric" })
          : demoDateLabel(calendarDate(from), {
              day: "numeric",
              month: "short",
            });
      return {
        from,
        to,
        label,
        partial: from !== start || to !== end,
        ...profitSummary(bucket.sales),
      };
    });
}

function rankings(sales: DemoSale[], sort: string | null) {
  const rows = new Map<
    string,
    {
      productId: string;
      itemType: "Product" | "Combo";
      name: string;
      qty: number;
      totalAmountCents: number;
      components: Map<string, { productName: string; qty: number }>;
    }
  >();
  for (const item of sales.flatMap((sale) => sale.items)) {
    const productId = item.comboId ?? item.productId ?? item.id;
    const row = rows.get(productId) ?? {
      productId,
      itemType: item.itemType ?? "Product",
      name: item.name,
      qty: 0,
      totalAmountCents: 0,
      components: new Map(),
    };
    row.qty += item.qty;
    row.totalAmountCents += item.lineTotalAmountCents;
    for (const component of item.components ?? []) {
      const current = row.components.get(component.productId);
      row.components.set(component.productId, {
        productName: component.productName,
        qty: (current?.qty ?? 0) + component.qty,
      });
    }
    rows.set(productId, row);
  }
  return [...rows.values()]
    .sort((a, b) =>
      sort === "revenue"
        ? b.totalAmountCents - a.totalAmountCents
        : b.qty - a.qty,
    )
    .map(({ components, ...row }) => ({
      ...row,
      components: [...components.values()],
    }));
}

function consumption(sales: DemoSale[]) {
  const rows = new Map<string, ReportProductConsumptionItem>();
  for (const sale of sales) {
    for (const item of sale.items) {
      const parts = item.productId
        ? [{ productId: item.productId, productName: item.name, qty: item.qty }]
        : (item.components ?? []);
      for (const part of parts) {
        const row = rows.get(part.productId) ?? {
          productId: part.productId,
          name: part.productName,
          directQty: 0,
          comboQty: 0,
          deliveredQty: 0,
          reservedQty: 0,
          totalQty: 0,
        };
        if (item.productId) row.directQty += part.qty;
        else row.comboQty += part.qty;
        if (sale.deliveryStatus === "Entregado") row.deliveredQty += part.qty;
        else row.reservedQty += part.qty;
        row.totalQty += part.qty;
        rows.set(part.productId, row);
      }
    }
  }
  return [...rows.values()].sort((a, b) => b.totalQty - a.totalQty);
}

export function reportsRequest(data: DemoData, request: DemoRequest) {
  const {
    path: [, section, detail],
    query,
  } = request;
  const today = formatDateInputAR();
  const month = today.slice(0, 7);
  const confirmed = data.sales.filter((sale) => sale.status === "Confirmada");
  const daySales = confirmed.filter(
    (sale) => calendarDate(sale.date) === today,
  );
  const monthSales = confirmed.filter((sale) =>
    calendarDate(sale.date).startsWith(month),
  );
  const pending = confirmed.filter(
    (sale) => sale.deliveryStatus === "Pendiente",
  );
  const total = (sales: DemoSale[]) =>
    sum(sales, (sale) => sale.totalAmountCents);
  const productCount = data.products.filter((item) => !item.archived).length;
  if (section === "dashboard") {
    const stocks = stockRows(data);
    return {
      todayProfit: profitSummary(
        deliveredSales(data).filter(
          (sale) => calendarDate(sale.deliveredAt!) === today,
        ),
      ),
      todayTotalAmountCents: total(daySales),
      monthlyTotalAmountCents: total(monthSales),
      confirmedSalesCount: confirmed.length,
      stockValueAmountCents: sum(stocks, (row) => row.totalValueCents),
      productCount,
      recentSales: data.sales.slice(0, 6),
      pendingDeliveries: pending.slice(0, 6),
      pendingDeliveriesTotalAmountCents: total(pending),
      stockAlerts: stocks
        .filter((row) => row.availableStock <= row.minStock)
        .sort((a, b) => a.availableStock - b.availableStock),
    };
  }
  const range = rangeFromQuery(query);
  const filtered = confirmed.filter((sale) => matchesRange(sale.date, range));
  if (section === "commercial") {
    const scoped = query.has("from");
    const purchases = data.purchases.filter(
      (purchase) =>
        purchase.status === "Registrada" &&
        (scoped
          ? matchesRange(purchase.date, range)
          : calendarDate(purchase.date).startsWith(month)),
    );
    const monthlyPurchasesAmountCents = sum(
      purchases,
      (purchase) => purchase.totalAmountCents,
    );
    const monthlyTotalAmountCents = total(scoped ? filtered : monthSales);
    const filteredPending = filtered.filter(
      (sale) => sale.deliveryStatus === "Pendiente",
    );
    return {
      sales: filtered,
      dailyTotalAmountCents: total(
        daySales.filter((sale) => !scoped || matchesRange(sale.date, range)),
      ),
      monthlyTotalAmountCents,
      monthlyPurchasesAmountCents,
      salesPurchasesDifferenceAmountCents:
        monthlyTotalAmountCents - monthlyPurchasesAmountCents,
      deliveredSalesCount: filtered.length - filteredPending.length,
      pendingSalesCount: filteredPending.length,
      pendingSalesTotalAmountCents: total(filteredPending),
      productCount,
    };
  }
  if (section === "sales") return filtered;
  if (section === "top-products") return rankings(filtered, query.get("sort"));
  if (section === "product-consumption") return consumption(filtered);
  if (section === "payment-methods") {
    const grouped = new Map<string, DemoSale[]>();
    for (const sale of filtered) {
      const sales = grouped.get(sale.payment) ?? [];
      sales.push(sale);
      grouped.set(sale.payment, sales);
    }
    const overall = total(filtered);
    return [...grouped.entries()].map(([label, sales]) => ({
      label,
      paymentMethodId: sales[0].paymentMethodId,
      totalAmountCents: total(sales),
      salesCount: sales.length,
      pct: overall ? Math.round((total(sales) * 100) / overall) : 0,
    }));
  }
  if (section === "sales-series" || section === "units-series") {
    const period =
      query.get("period") ?? (section === "units-series" ? "week" : "hour");
    const units = section === "units-series";
    const params = new URLSearchParams(query);
    params.set("period", period);
    if (units) params.set("units", "1");
    const points = salesBuckets(params, today).map((bucket) => {
      const sales = confirmed.filter((sale) => matchesRange(sale.date, bucket));
      return {
        ...bucket,
        units: sum(sales, (sale) => sum(sale.items, (item) => item.qty)),
        v: total(sales),
        fullLabel:
          period === "hour" && !query.has("from")
            ? formatTimeAR(bucket.from)
            : bucket.fullLabel,
      };
    });
    return {
      period,
      meta: units
        ? {
            title: "Unidades vendidas",
            subtitle: period === "week" ? "Últimos 7 días" : "Últimos 30 días",
          }
        : { title: "Ventas en el período", subtitle: "Total por fecha" },
      points,
    };
  }
  if (section === "profit") {
    const sales = deliveredSales(data).filter((sale) =>
      matchesRange(sale.deliveredAt!, range),
    );
    const summary = profitSummary(sales);
    if (detail === "sales") {
      const page = Number(query.get("page") ?? 1);
      const pageSize = Number(query.get("pageSize") ?? 10);
      const items = sales
        .slice((page - 1) * pageSize, page * pageSize)
        .map((sale) => ({
          ...profitSummary([sale]),
          id: sale.id,
          number: sale.number,
          customerName: sale.customerName ?? null,
          saleDate: sale.date,
          deliveredAt: sale.deliveredAt,
          missingCost: false,
        }));
      return {
        ...range,
        summary,
        items,
        page,
        pageSize,
        total: sales.length,
        totalPages: Math.ceil(sales.length / pageSize),
      };
    }
    const groupBy = (query.get("groupBy") ?? "day") as ProfitGrouping;
    return {
      ...range,
      summary,
      groupBy,
      buckets: profitBuckets(sales, range, groupBy),
    };
  }
  throw new DemoError("Reporte no disponible.", 404);
}

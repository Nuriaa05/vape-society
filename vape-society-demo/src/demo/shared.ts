import { formatDateInputAR, TZ } from "@/lib/formatters";
import type { DemoData, DemoEvent, DemoSale } from "./model";

export class DemoError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function findById<T extends { id: string }>(
  records: T[],
  id: string,
  label: string,
): T {
  const record = records.find((item) => item.id === id);
  if (!record) throw new DemoError(`${label} no disponible.`, 404);
  return record;
}

export function includesText(
  query: string | null,
  ...values: Array<string | null | undefined>
) {
  const normalized = query?.trim().toLocaleLowerCase("es-AR");
  return (
    !normalized ||
    values.some((value) =>
      value?.toLocaleLowerCase("es-AR").includes(normalized),
    )
  );
}

export function sum<T>(items: T[], select: (item: T) => number) {
  return items.reduce((total, item) => total + select(item), 0);
}

export function page<T>(items: T[], query: URLSearchParams, defaultTake = 50) {
  const skip = Math.max(0, Number(query.get("skip") ?? 0));
  const take = Math.max(1, Number(query.get("take") ?? defaultTake));
  return {
    items: items.slice(skip, skip + take),
    total: items.length,
    hasMore: skip + take < items.length,
  };
}

export function calendarDate(date: string) {
  return date.length === 10 ? date : formatDateInputAR(date);
}

export function shiftDay(day: string, count: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function demoDate(day: string, time = "12:00") {
  return new Date(`${day}T${time}:00-03:00`).toISOString();
}

export function demoDateLabel(
  day: string,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: TZ, ...options }).format(
    new Date(demoDate(day)),
  );
}

export function addEvent(
  data: DemoData,
  event: Omit<DemoEvent, "id" | "occurredAt">,
) {
  data.history.unshift({
    ...event,
    id: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
  });
}

export function saleQuantities(items: DemoSale["items"]) {
  const quantities = new Map<string, number>();
  for (const item of items) {
    const components = item.productId
      ? [{ productId: item.productId, qty: item.qty }]
      : (item.components ?? []);
    for (const { productId, qty } of components) {
      quantities.set(productId, (quantities.get(productId) ?? 0) + qty);
    }
  }
  return quantities;
}

export function reservedQuantity(data: DemoData, productId: string) {
  return sum(
    data.sales.filter(
      (sale) =>
        sale.status === "Confirmada" && sale.deliveryStatus === "Pendiente",
    ),
    (sale) => saleQuantities(sale.items).get(productId) ?? 0,
  );
}

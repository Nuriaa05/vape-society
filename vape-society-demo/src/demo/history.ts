import type { CsvCell } from "@/lib/csv";
import { formatDateTimeAR } from "@/lib/formatters";
import type { DemoData, DemoRequest } from "./model";
import { deliveredSales } from "./reports";
import {
  calendarDate,
  demoDateLabel,
  DemoError,
  includesText,
  page,
} from "./shared";

export function historyRequest(data: DemoData, request: DemoRequest) {
  const {
    path: [, section],
    query,
  } = request;
  if (section === "months") {
    const counts = new Map<string, number>();
    for (const event of data.history) {
      const month = calendarDate(event.occurredAt).slice(0, 7);
      counts.set(month, (counts.get(month) ?? 0) + 1);
    }
    return [...counts]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, eventCount]) => ({
        month,
        eventCount,
        label: demoDateLabel(`${month}-01`, { month: "long", year: "numeric" }),
      }));
  }
  return page(
    data.history.filter((event) => {
      const day = calendarDate(event.occurredAt);
      return (
        (!query.get("month") || day.startsWith(query.get("month")!)) &&
        (!query.get("day") || day === query.get("day")) &&
        (!query.get("type") || event.type === query.get("type")) &&
        includesText(
          query.get("query"),
          event.title,
          event.description,
          event.status,
        )
      );
    }),
    query,
  );
}

export function exportRequest(
  data: DemoData,
  request: DemoRequest,
): CsvCell[][] {
  switch (request.path[1]) {
    case "sale-profits":
      return [
        [
          "Comprobante",
          "Fecha de venta",
          "Fecha de entrega",
          "Total ARS",
          "Costo ARS",
          "Ganancia ARS",
        ],
        ...deliveredSales(data).map((sale) => [
          sale.number,
          formatDateTimeAR(sale.date),
          formatDateTimeAR(sale.deliveredAt!),
          sale.totalAmountCents / 100,
          sale.costAmountCents / 100,
          (sale.totalAmountCents - sale.costAmountCents) / 100,
        ]),
      ];
    case "customer-plans":
      return [
        ["Identificador", "Cliente", "Título", "Monto ARS", "Estado", "Venta"],
        ...data.plans.map((plan) => [
          plan.id,
          data.customers.find((item) => item.id === plan.customerId)?.name,
          plan.title,
          (plan.totalAmountCents ?? 0) / 100,
          plan.status,
          plan.saleId,
        ]),
      ];
    case "collections":
      return [
        [
          "Cobro",
          "Cliente",
          "Fecha",
          "Monto ARS",
          "Medio de pago",
          "Fecha de reversión",
        ],
        ...data.collections.map((entry) => [
          entry.id,
          data.customers.find((item) => item.id === entry.customerId)?.name,
          entry.date,
          entry.amountCents / 100,
          entry.paymentMethodName,
          entry.reversedAt,
        ]),
      ];
    case "collection-allocations":
      return [
        ["Cobro", "Cuota", "Monto ARS"],
        ...data.collections.flatMap((entry) =>
          entry.allocations.map((allocation) => [
            entry.id,
            allocation.installmentId,
            allocation.amountCents / 100,
          ]),
        ),
      ];
    case "card-accreditations":
      return [
        [
          "Comprobante",
          "Procesador",
          "Fecha",
          "Bruto ARS",
          "Comisión ARS",
          "Neto ARS",
          "Fecha de reversión",
        ],
        ...data.settlements.flatMap((row) =>
          row.accreditations.map((entry) => [
            row.saleNumber,
            row.processor,
            entry.date,
            entry.grossAmountCents / 100,
            entry.feeAmountCents / 100,
            entry.netAmountCents / 100,
            entry.reversedAt,
          ]),
        ),
      ];
    case "refunds":
      return [
        [
          "Reintegro",
          "Venta",
          "Plan",
          "Fecha",
          "Monto ARS",
          "Motivo",
          "Fecha de reversión",
        ],
        ...data.refunds.map((entry) => [
          entry.id,
          entry.saleId,
          entry.planId,
          entry.date,
          entry.amountCents / 100,
          entry.reason,
          entry.reversedAt,
        ]),
      ];
    default:
      throw new DemoError(
        "Esta exportación requiere los registros detallados del sistema completo.",
        501,
      );
  }
}

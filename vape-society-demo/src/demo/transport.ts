import {
  catalogRequest,
  combosRequest,
  couponsRequest,
  priceListsRequest,
  productsRequest,
  settingsRequest,
  suppliersRequest,
} from "./catalog";
import { cardsRequest, collectionsRequest, customersRequest } from "./finance";
import { exportRequest, historyRequest } from "./history";
import { purchasesRequest, stockRequest } from "./inventory";
import { payablesRequest } from "./payables";
import { reportsRequest } from "./reports";
import { salesRequest } from "./sales";
import { DemoError } from "./shared";
import { loadDemoData, saveDemoData } from "./state";
import type { DemoData, DemoRequest } from "./model";

const handlers: Record<
  string,
  (data: DemoData, request: DemoRequest) => unknown
> = {
  catalog: catalogRequest,
  combos: combosRequest,
  coupons: couponsRequest,
  products: productsRequest,
  suppliers: suppliersRequest,
  settings: settingsRequest,
  "price-lists": priceListsRequest,
  "supplier-payables": payablesRequest,
  purchases: purchasesRequest,
  stock: stockRequest,
  sales: salesRequest,
  customers: customersRequest,
  collections: collectionsRequest,
  "card-settlements": cardsRequest,
  reports: reportsRequest,
  history: historyRequest,
  "data-exports": exportRequest,
};

export const demoFetch: typeof fetch = async (url, options) => {
  const { pathname, searchParams } = new URL(String(url));
  const path = pathname
    .replace(/^\/api\//, "")
    .split("/")
    .map(decodeURIComponent);
  const method = options?.method ?? "GET";
  const handler = Object.hasOwn(handlers, path[0])
    ? handlers[path[0]]
    : undefined;
  if (!handler) {
    return Response.json(
      { message: "Esta función no está disponible en la demo." },
      { status: 501 },
    );
  }

  try {
    const input =
      typeof options?.body === "string"
        ? (JSON.parse(options.body) as unknown)
        : undefined;
    const data = loadDemoData();
    const result = handler(data, { method, path, query: searchParams, input });
    const readOnly =
      method === "GET" ||
      pathname === "/api/sales/quote" ||
      pathname === "/api/price-lists/preview";
    if (!readOnly) saveDemoData(data);
    return result === undefined
      ? new Response(null, { status: 204 })
      : Response.json(result);
  } catch (error) {
    if (error instanceof DemoError) {
      return Response.json(
        { message: error.message },
        { status: error.status },
      );
    }
    console.error(error);
    return Response.json(
      { message: "No se pudo procesar esta operación de la demo." },
      { status: 500 },
    );
  }
};

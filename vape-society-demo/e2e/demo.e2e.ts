import { expect, test } from "playwright/test";

test("uses the bundled demo data without API or external requests", async ({
  page,
  baseURL,
}) => {
  const requests: string[] = [];
  const errors: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL || /^\/(api|health)(\/|$)/.test(url.pathname)) {
      requests.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/");
  await expect(page.getByText("Ventas recientes")).toBeVisible();

  for (const [section, sample] of [
    ["Productos", "Pod Menta Polar"],
    ["Combos", "Kit Dúo Menta y Sandía"],
    ["Stock", "Pod Menta Polar"],
    ["Compras", "Distribuidora Horizonte"],
    ["Clientes y cobranzas", "Martina Vega"],
    ["Proveedores", "Distribuidora Horizonte"],
    ["Ventas", "DEMO-0001"],
    ["Nueva venta", "Confirmar venta"],
    ["Historial", "Venta DEMO-0008"],
    ["Reportes", "Pod Menta Polar"],
    ["Configuración", "Datos y modo del sistema"],
  ]) {
    await page
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("button", { name: section, exact: true })
      .click();
    await expect(page.getByText(sample, { exact: true }).first()).toBeVisible();
  }

  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});

test("records a sale, updates stock and restores the sample data on request", async ({
  page,
}) => {
  await page.goto("/nueva-venta");
  await page
    .getByRole("textbox", {
      name: "Buscar producto o combo por nombre o código",
    })
    .fill("Pod Menta Polar");
  await page.getByRole("button", { name: /Pod Menta Polar/ }).click();
  await page
    .getByRole("button", { name: "Transferencia", exact: true })
    .click();
  await page.getByLabel("Cupón de descuento").fill("DEMO10");
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page.getByText("Cupón aplicado: DEMO10")).toBeVisible();
  await page
    .getByRole("button", { name: "Confirmar venta", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Imprimir comprobante/ }),
  ).toBeVisible();

  await page.goto("/ventas");
  const receipt = page.getByText("DEMO-0009", { exact: true });
  await expect(receipt).toBeVisible();
  await page.reload();
  await expect(receipt).toBeVisible();

  await page.goto("/stock");
  const product = page
    .getByRole("row")
    .filter({
      has: page.getByText("Pod Menta Polar", { exact: true }),
    })
    .first();
  await expect(
    product.getByRole("cell").nth(3).getByText("23", { exact: true }),
  ).toBeVisible();

  await page.goto("/configuracion");
  await page
    .getByRole("button", { name: /Datos Restablecer y exportar/ })
    .click();
  await page
    .getByRole("button", { name: "Restablecer demo", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Restablecer datos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Configuración", exact: true }),
  ).toBeVisible();
  await page.goto("/ventas");
  await expect(page.getByText("DEMO-0001", { exact: true })).toBeVisible();
  await expect(receipt).toHaveCount(0);
});

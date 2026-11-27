import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import "./styles.css";
import { getRouter } from "./router";
import { AppearanceProvider } from "./components/appearance-provider";
import { demoFetch } from "./demo/transport";
import { setApiTransport } from "./lib/api-client";

setApiTransport(demoFetch);

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("No se encontró el contenedor principal de la demo.");
}

createRoot(rootElement).render(
  <StrictMode>
    <AppearanceProvider>
      <RouterProvider router={getRouter()} />
    </AppearanceProvider>
  </StrictMode>,
);

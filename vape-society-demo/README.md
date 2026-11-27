# Vape Society Demo

Esta copia del frontend de Vape Society se ejecuta como una aplicación web estática. Los datos son ficticios y los cambios se guardan en el navegador. La fuente de la copia es el commit `b16caa1`. [Repositorio de Vape Society](https://github.com/Nuriaa05/vape-society)

## Abrir la demo

Ejecutá estos comandos desde esta carpeta con Node.js 24.15 o posterior de la rama 24.

```powershell
npm ci
npm run dev
```

Abrí <http://127.0.0.1:4180>. Para generar el compilado en `dist/`, ejecutá `npm run build`. Podés probarlo con `npm run preview` en <http://127.0.0.1:4181>. El compilado se puede servir desde la raíz de un hosting estático que reenvíe las rutas de la aplicación a `index.html`.

## Probar los flujos

- Agregá **Pod Menta Polar** en **Nueva venta**, aplicá el cupón **DEMO10** y confirmá con **Transferencia**. Revisá el comprobante en **Ventas** y el movimiento en **Stock**.
- Abrí **Cobranzas** para consultar las cuotas de **Martina Vega**. La demo incluye un saldo anterior y una deuda de ejemplo en **Proveedores**.
- Usá **Configuración → Datos → Restablecer demo** para volver a los ejemplos. La persistencia se limita al navegador y a la dirección y puerto desde donde abras la demo.

La demo simula operaciones comerciales y financieras, con una valuación simplificada de stock. La impresión abre el diálogo del navegador. La importación y los respaldos SQLite, la impresión de escritorio, el detalle FIFO y los reintegros con cancelación de acreditaciones quedan reservados al sistema completo.

## Verificación

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

Con el compilado servido por `npm run preview` y Chromium de Playwright instalado (`npx playwright install chromium`), ejecutá `npm run test:demo`.

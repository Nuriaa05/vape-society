import { createDemoData } from "./fixtures";
import type { DemoData } from "./model";
import { DemoError } from "./shared";

const storageKey = "vape-society-demo-data-v1";

export function saveDemoData(data: DemoData) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
  } catch {
    throw new DemoError("El navegador no pudo guardar los cambios de la demo.");
  }
}

export function loadDemoData(): DemoData {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) return JSON.parse(stored) as DemoData;
  } catch {
    // Los ejemplos siguen disponibles con el almacenamiento bloqueado.
  }
  const data = createDemoData();
  try {
    saveDemoData(data);
  } catch {
    return data;
  }
  return data;
}

export function resetDemoData() {
  saveDemoData(createDemoData());
}

import { describe, it, expect } from "vitest";
import { textoEstadoTarjeta } from "./etiquetas";

describe("textoEstadoTarjeta", () => {
  const t = (estado: "pagado" | "vencido" | "vence_pronto" | "pendiente", vence = "2026-12-02") => ({ estado, vence });

  it("dice cuándo vence o cuánto hace que venció", () => {
    expect(textoEstadoTarjeta(t("pendiente"), "2026-11-26")).toBe("vence el 2 dic");
    expect(textoEstadoTarjeta(t("vence_pronto"), "2026-12-02")).toBe("vence hoy");
    expect(textoEstadoTarjeta(t("vence_pronto"), "2026-12-01")).toBe("vence mañana");
    expect(textoEstadoTarjeta(t("vence_pronto"), "2026-11-30")).toBe("vence en 2 días");
    expect(textoEstadoTarjeta(t("vencido"), "2026-12-03")).toBe("venció ayer");
    expect(textoEstadoTarjeta(t("vencido"), "2026-12-05")).toBe("venció hace 3 días");
    expect(textoEstadoTarjeta(t("pagado"), "2026-12-05")).toBe("pagado");
  });
});

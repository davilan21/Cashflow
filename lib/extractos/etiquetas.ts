import { diasEntre } from "@/lib/ciclo";
import { etiquetaFechaCorta } from "@/lib/pagos/etiquetas";
import type { ResumenTarjeta } from "./calculo";

export function textoEstadoTarjeta(t: Pick<ResumenTarjeta, "estado" | "vence">, hoy: string): string {
  switch (t.estado) {
    case "pagado":
      return "pagado";
    case "vencido": {
      const n = diasEntre(t.vence, hoy);
      return n === 1 ? "venció ayer" : `venció hace ${n} días`;
    }
    case "vence_pronto": {
      const n = diasEntre(hoy, t.vence);
      return n === 0 ? "vence hoy" : n === 1 ? "vence mañana" : `vence en ${n} días`;
    }
    default:
      return `vence el ${etiquetaFechaCorta(t.vence)}`;
  }
}

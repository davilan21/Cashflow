import { cicloPago, desplazarMes, mesDe } from "@/lib/ciclo";
import { nombreMes } from "@/lib/labels";
import { estadoCiclo } from "@/lib/plan/calculo";
import { estadoPago, type EstadoPago } from "@/lib/pagos/estado";
import type { NuevoExtracto } from "./queries";
import type { TarjetaAbono, TarjetaExtracto } from "@/lib/types";

export interface ResumenTarjeta {
  extractoId: string;
  tarjeta: string;
  nombre: string;
  vence: string;
  pagoTotal: number;
  pagoMinimo: number;
  abonado: number;
  /** Lo que falta para el pago total; nunca negativo. */
  falta: number;
  /** Lo abonado por encima del pago total. */
  aFavor: number;
  minimoCubierto: boolean;
  estado: EstadoPago;
}

export interface ResumenAPagar {
  tarjetas: ResumenTarjeta[];
  pagoTotal: number;
  abonado: number;
  falta: number;
  /** El vencimiento más cercano entre las tarjetas que todavía deben algo. */
  venceMasProximo: string | null;
}

/** Lo que dicen los extractos de `ciclo` menos lo abonado contra cada uno. */
export function resumenAPagar(extractos: TarjetaExtracto[], abonos: TarjetaAbono[], ciclo: string, hoy: string): ResumenAPagar {
  const tarjetas = extractos
    .filter((e) => e.ciclo === ciclo)
    .map((e): ResumenTarjeta => {
      const abonado = abonos.filter((a) => a.extracto_id === e.id).reduce((s, a) => s + a.monto, 0);
      const falta = Math.max(0, e.pago_total - abonado);
      return {
        extractoId: e.id,
        tarjeta: e.tarjeta,
        nombre: e.nombre,
        vence: e.vence,
        pagoTotal: e.pago_total,
        pagoMinimo: e.pago_minimo,
        abonado,
        falta,
        aFavor: Math.max(0, abonado - e.pago_total),
        minimoCubierto: abonado >= e.pago_minimo,
        estado: estadoPago(e.vence, falta === 0, hoy),
      };
    })
    .sort((a, b) => a.vence.localeCompare(b.vence) || a.nombre.localeCompare(b.nombre));

  const pendientes = tarjetas.filter((t) => t.falta > 0);
  return {
    tarjetas,
    pagoTotal: tarjetas.reduce((s, t) => s + t.pagoTotal, 0),
    abonado: tarjetas.reduce((s, t) => s + t.abonado, 0),
    falta: tarjetas.reduce((s, t) => s + t.falta, 0),
    venceMasProximo: pendientes.length ? pendientes[0].vence : null,
  };
}

/**
 * De qué ciclo son los extractos que muestra el bloque cuando se mira
 * `cicloVisto`. Un ciclo cerrado muestra los suyos. En el ciclo en curso se
 * siguen viendo los del anterior mientras haya algo por pagar o no haya
 * vencido; sin extractos, hasta su fecha de pago (para invitar a cargarlos).
 */
export function cicloDelBloque(cicloVisto: string, extractos: TarjetaExtracto[], abonos: TarjetaAbono[], hoy: string): string | null {
  const estado = estadoCiclo(cicloVisto, hoy);
  if (estado === "cerrado") return cicloVisto;
  if (estado === "no_iniciado") return null;

  const anterior = desplazarMes(cicloVisto, -1);
  const r = resumenAPagar(extractos, abonos, anterior, hoy);
  if (r.tarjetas.length === 0) return hoy <= cicloPago(anterior) ? anterior : null;
  return r.tarjetas.some((t) => t.falta > 0 || t.vence >= hoy) ? anterior : null;
}

/** La fecha límite de un extracto cae en el mes siguiente al ciclo que factura. */
export function venceCoincideConCiclo(ciclo: string, vence: string): boolean {
  return mesDe(vence) === desplazarMes(ciclo, 1);
}

/**
 * Un monto escrito a mano, en formato colombiano: los puntos separan miles y
 * la coma, los centavos (que se descartan). null si no hay pesos.
 */
export function parsearMonto(texto: string): number | null {
  const limpio = texto.replace(/[^\d.,]/g, "");
  const partes = limpio.split(",");
  // Una sola coma, al final y con 1 o 2 decimales. "5,481,383" o "5,694,138.37"
  // (formato estadounidense) se rechazan en vez de leerse como 5.
  if (partes.length > 2 || (partes.length === 2 && !/^\d{1,2}$/.test(partes[1]))) return null;
  const pesos = partes[0].replace(/\./g, "");
  return pesos ? Number(pesos) : null;
}

/** Clave de una tarjeta que no está en `expenses`, a partir de sus últimos 4 dígitos. */
export function claveTarjetaOtra(ultimos4: string): string | null {
  const d = ultimos4.trim();
  return /^\d{4}$/.test(d) ? `otra-${d}` : null;
}

/** El estado local tras borrar un extracto: la base borra sus abonos en cascada, la pantalla también. */
export function quitarExtracto(
  extractos: TarjetaExtracto[],
  abonos: TarjetaAbono[],
  id: string,
): { extractos: TarjetaExtracto[]; abonos: TarjetaAbono[] } {
  return {
    extractos: extractos.filter((e) => e.id !== id),
    abonos: abonos.filter((a) => a.extracto_id !== id),
  };
}


/** Lo que muestra el bloque, o null si no va. Con un error de lectura no va: no se sabe si hay extractos. */
export function bloqueAPagar(
  cicloVisto: string,
  extractos: TarjetaExtracto[],
  abonos: TarjetaAbono[],
  hoy: string,
  lecturaFallida: boolean
): { ciclo: string; resumen: ResumenAPagar } | null {
  if (lecturaFallida) return null;
  const ciclo = cicloDelBloque(cicloVisto, extractos, abonos, hoy);
  return ciclo ? { ciclo, resumen: resumenAPagar(extractos, abonos, ciclo, hoy) } : null;
}

export interface FormExtracto {
  /** Al editar, la clave guardada: no se regenera (puede no tener la forma otra-NNNN). */
  tarjetaFija: string | null;
  opcion: "principal" | "respaldo" | "otra";
  ultimos4: string;
  nombre: string;
  total: string;
  minimo: string;
  vence: string;
  corte: string;
}

/** Valida el formulario con las mismas reglas que la base, para dar un mensaje claro en vez de un error de check. */
export function validarExtracto(form: FormExtracto, ciclo: string): { datos: NuevoExtracto } | { error: string } {
  const tarjeta = form.tarjetaFija ?? (form.opcion === "otra" ? claveTarjetaOtra(form.ultimos4) : form.opcion);
  if (!tarjeta) return { error: "Escribe los últimos 4 dígitos de la tarjeta." };
  const nombre = form.nombre.trim();
  if (!nombre) return { error: "Ponle un nombre a la tarjeta." };
  const pagoTotal = parsearMonto(form.total);
  if (pagoTotal === null) return { error: "Escribe el pago total del extracto." };
  const pagoMinimo = form.minimo.trim() ? parsearMonto(form.minimo) : 0;
  if (pagoMinimo === null) return { error: "Escribe el pago mínimo como aparece en el extracto." };
  if (pagoMinimo > pagoTotal) return { error: "El mínimo no puede ser mayor que el pago total." };
  if (!form.vence || !venceCoincideConCiclo(ciclo, form.vence)) {
    const m = desplazarMes(ciclo, 1);
    return { error: `La fecha límite tiene que caer en ${nombreMes(m)} de ${m.slice(0, 4)}.` };
  }
  return {
    datos: {
      tarjeta,
      nombre: nombre.slice(0, 60),
      ciclo,
      fecha_corte: form.corte || null,
      vence: form.vence,
      pago_total: pagoTotal,
      pago_minimo: pagoMinimo,
    },
  };
}

/** El extracto ya cargado de esa tarjeta en ese ciclo: "+ Extracto" lo edita en vez de pisarlo a ciegas. */
export function extractoExistente(extractos: TarjetaExtracto[], ciclo: string, tarjeta: string | null): TarjetaExtracto | undefined {
  return tarjeta ? extractos.find((e) => e.ciclo === ciclo && e.tarjeta === tarjeta) : undefined;
}

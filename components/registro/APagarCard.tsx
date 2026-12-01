import { pesos } from "@/lib/money";
import { etiquetaCiclo, etiquetaPago } from "@/lib/labels";
import { etiquetaFechaCorta } from "@/lib/pagos/etiquetas";
import { textoEstadoTarjeta } from "@/lib/extractos/etiquetas";
import type { ResumenAPagar, ResumenTarjeta } from "@/lib/extractos/calculo";

const COLOR_ESTADO: Record<ResumenTarjeta["estado"], string> = {
  pagado: "#3A6644",
  vencido: "#8E3733",
  vence_pronto: "#8A5A12",
  pendiente: "inherit",
  sin_dia: "inherit",
};

export function APagarCard({
  ciclo,
  esCicloAnterior,
  resumen,
  hoy,
  soloLectura,
  onNuevoExtracto,
  onEditarExtracto,
  onAbonar,
}: {
  ciclo: string;
  esCicloAnterior: boolean;
  resumen: ResumenAPagar;
  hoy: string;
  soloLectura: boolean;
  onNuevoExtracto: () => void;
  onEditarExtracto: (extractoId: string) => void;
  onAbonar: (extractoId: string) => void;
}) {
  const vacio = resumen.tarjetas.length === 0;
  const titulo = esCicloAnterior
    ? `A pagar · ciclo ${etiquetaCiclo(ciclo)}`
    : resumen.venceMasProximo
      ? `A pagar · vence ${etiquetaFechaCorta(resumen.venceMasProximo)}`
      : "A pagar";

  return (
    <div className="bg-surface border border-line rounded-2xl p-4 mb-3.5">
      <div className="flex justify-between items-baseline gap-2.5 mb-2">
        <div className="text-[11px] tracking-wider uppercase text-muted font-semibold">{titulo}</div>
        {!vacio && (
          <div className="text-[13px] text-muted num">
            {resumen.falta > 0 ? `falta ${pesos(resumen.falta)}` : "todo pagado"}
          </div>
        )}
      </div>

      {vacio ? (
        <p className="text-[13px] text-muted leading-relaxed">
          Todavía no cargaste el extracto de este ciclo. Se paga el {etiquetaPago(ciclo)}.
        </p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {resumen.tarjetas.map((t) => (
            <li key={t.extractoId} className="py-2.5 flex justify-between gap-3">
              <div className="min-w-0">
                {soloLectura ? (
                  <div className="text-sm font-medium text-ink">{t.nombre}</div>
                ) : (
                  <button
                    onClick={() => onEditarExtracto(t.extractoId)}
                    className="text-sm font-medium text-ink bg-transparent border-none p-0 cursor-pointer underline decoration-dotted underline-offset-[3px]"
                  >
                    {t.nombre}
                  </button>
                )}
                <div className="text-xs text-muted num mt-0.5">
                  total {pesos(t.pagoTotal)} · mínimo {pesos(t.pagoMinimo)}
                  {t.minimoCubierto && t.falta > 0 && t.pagoMinimo > 0 ? " ✓" : ""}
                </div>
                <div className="text-xs text-muted num">
                  abonado {pesos(t.abonado)} · falta {pesos(t.falta)}
                  {t.aFavor > 0 ? ` · a favor ${pesos(t.aFavor)}` : ""}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {!soloLectura && (
                  <button
                    onClick={() => onAbonar(t.extractoId)}
                    className="text-xs text-ink border border-line rounded-lg px-2.5 py-1.5 bg-surface cursor-pointer"
                  >
                    Abonar
                  </button>
                )}
                <span className="text-xs" style={{ color: COLOR_ESTADO[t.estado] }}>
                  {textoEstadoTarjeta(t, hoy)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex justify-between items-center gap-2.5 mt-2.5">
        {!vacio ? <span className="text-sm text-ink font-medium num">Total {pesos(resumen.pagoTotal)}</span> : <span />}
        {!soloLectura && (
          <button
            onClick={onNuevoExtracto}
            className="text-xs text-ink border border-line rounded-lg px-2.5 py-1.5 bg-surface cursor-pointer"
          >
            + Extracto
          </button>
        )}
      </div>

      <p className="text-[12px] text-muted leading-relaxed mt-2.5">
        El consumo del ciclo y lo que cobra el banco no son iguales: el banco suma saldo arrastrado e intereses y resta abonos.
      </p>
    </div>
  );
}

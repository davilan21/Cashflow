"use client";

import { useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { hoyISO } from "@/lib/ciclo";
import { pesos } from "@/lib/money";
import { etiquetaFechaCorta } from "@/lib/pagos/etiquetas";
import { parsearMonto, type ResumenTarjeta } from "@/lib/extractos/calculo";
import type { TarjetaAbono } from "@/lib/types";

const etiqueta = "block text-[11px] tracking-wider uppercase text-muted font-semibold mt-3.5";
const campo = "w-full border-[1.5px] border-line rounded-lg px-3 py-2.5 text-[15px] text-ink mt-1.5";

export function AbonoModal({
  resumen,
  abonos,
  onRegistrar,
  onBorrar,
  onCerrar,
}: {
  resumen: ResumenTarjeta;
  /** Los abonos de este extracto. */
  abonos: TarjetaAbono[];
  onRegistrar: (monto: number, fecha: string, nota: string | null) => Promise<void>;
  onBorrar: (abonoId: string) => void;
  onCerrar: () => void;
}) {
  const [monto, setMonto] = useState(resumen.falta > 0 ? resumen.falta.toLocaleString("es-CO") : "");
  const [fecha, setFecha] = useState(hoyISO());
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  // Un doble toque o Enter + clic no puede insertar el abono dos veces.
  // El ref corta en el mismo tick; el estado deshabilita el botón.
  const enviandoRef = useRef(false);
  const [enviando, setEnviando] = useState(false);

  const registrar = async () => {
    if (enviandoRef.current) return;
    const m = parsearMonto(monto);
    if (!m || m <= 0) return setError("Escribe cuánto abonaste.");
    if (!fecha) return setError("Elige la fecha del abono.");
    enviandoRef.current = true;
    setEnviando(true);
    try {
      await onRegistrar(m, fecha, nota.trim() ? nota.trim().slice(0, 120) : null);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <Modal onClose={onCerrar}>
      <h3 className="text-[17px] font-semibold text-ink">Abonar a {resumen.nombre}</h3>
      <p className="text-[13px] text-muted mt-1.5 num">
        Total {pesos(resumen.pagoTotal)} · abonado {pesos(resumen.abonado)} · falta {pesos(resumen.falta)}
      </p>

      {abonos.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {abonos.map((a) => (
            <li key={a.id} className="py-2 flex justify-between items-center gap-2 text-[13px]">
              <span className="text-ink num">
                {etiquetaFechaCorta(a.fecha)} · {pesos(a.monto)}
                {a.nota ? <span className="text-muted"> · {a.nota}</span> : null}
              </span>
              <button
                onClick={() => onBorrar(a.id)}
                className="text-xs text-muted bg-transparent border-none cursor-pointer underline decoration-dotted underline-offset-[3px]"
              >
                Borrar
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className={etiqueta} htmlFor="abono-monto">
        Monto
      </label>
      <input
        id="abono-monto"
        autoFocus
        inputMode="decimal"
        value={monto}
        onChange={(e) => setMonto(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && registrar()}
        className={`${campo} num`}
      />

      <label className={etiqueta} htmlFor="abono-fecha">
        Fecha
      </label>
      <input id="abono-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />

      <label className={etiqueta} htmlFor="abono-nota">
        Nota (opcional)
      </label>
      <input id="abono-nota" maxLength={120} value={nota} onChange={(e) => setNota(e.target.value)} className={campo} />

      {error && (
        <p role="alert" className="text-[13px] text-alerta mt-3">
          {error}
        </p>
      )}

      <div className="flex gap-2 mt-4.5">
        <Button onClick={onCerrar}>Cerrar</Button>
        <Button variant="primary" onClick={registrar} disabled={enviando}>
          {enviando ? "Guardando…" : "Registrar abono"}
        </Button>
      </div>
    </Modal>
  );
}

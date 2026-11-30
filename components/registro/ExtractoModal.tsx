"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { cicloPago, desplazarMes } from "@/lib/ciclo";
import { etiquetaCiclo, NOMBRE_TARJETA, nombreMes } from "@/lib/labels";
import { claveTarjetaOtra, parsearMonto, venceCoincideConCiclo } from "@/lib/extractos/calculo";
import type { NuevoExtracto } from "@/lib/extractos/queries";
import type { TarjetaExtracto } from "@/lib/types";

type Opcion = "principal" | "respaldo" | "otra";

const etiqueta = "block text-[11px] tracking-wider uppercase text-muted font-semibold mt-3.5";
const campo = "w-full border-[1.5px] border-line rounded-lg px-3 py-2.5 text-[15px] text-ink mt-1.5";

const miles = (n: number) => n.toLocaleString("es-CO");

function opcionDe(tarjeta: string): Opcion {
  return tarjeta === "principal" || tarjeta === "respaldo" ? tarjeta : "otra";
}

export function ExtractoModal({
  ciclo,
  inicial,
  onGuardar,
  onBorrar,
  onCerrar,
}: {
  ciclo: string;
  /** null = extracto nuevo. */
  inicial: TarjetaExtracto | null;
  onGuardar: (datos: NuevoExtracto) => void;
  onBorrar: () => void;
  onCerrar: () => void;
}) {
  const [opcion, setOpcion] = useState<Opcion>(inicial ? opcionDe(inicial.tarjeta) : "principal");
  const [ultimos4, setUltimos4] = useState(inicial && opcionDe(inicial.tarjeta) === "otra" ? inicial.tarjeta.replace(/^otra-/, "") : "");
  const [nombre, setNombre] = useState(inicial?.nombre ?? NOMBRE_TARJETA.principal);
  const [total, setTotal] = useState(inicial ? miles(inicial.pago_total) : "");
  const [minimo, setMinimo] = useState(inicial ? miles(inicial.pago_minimo) : "");
  const [vence, setVence] = useState(inicial?.vence ?? cicloPago(ciclo));
  const [corte, setCorte] = useState(inicial?.fecha_corte ?? "");
  const [error, setError] = useState("");
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false);

  const elegir = (o: Opcion) => {
    setOpcion(o);
    if (o !== "otra") setNombre(NOMBRE_TARJETA[o]);
    else setNombre(ultimos4 ? `Tarjeta ·${ultimos4}` : "");
  };

  const guardar = () => {
    const tarjeta = opcion === "otra" ? claveTarjetaOtra(ultimos4) : opcion;
    if (!tarjeta) return setError("Escribe los últimos 4 dígitos de la tarjeta.");
    if (!nombre.trim()) return setError("Ponle un nombre a la tarjeta.");
    const pagoTotal = parsearMonto(total);
    const pagoMinimo = parsearMonto(minimo) ?? 0;
    if (pagoTotal === null) return setError("Escribe el pago total del extracto.");
    if (pagoMinimo > pagoTotal) return setError("El mínimo no puede ser mayor que el pago total.");
    if (!vence || !venceCoincideConCiclo(ciclo, vence)) {
      const m = desplazarMes(ciclo, 1);
      return setError(`La fecha límite tiene que caer en ${nombreMes(m)} de ${m.slice(0, 4)}.`);
    }
    onGuardar({
      tarjeta,
      nombre: nombre.trim().slice(0, 60),
      ciclo,
      fecha_corte: corte || null,
      vence,
      pago_total: pagoTotal,
      pago_minimo: pagoMinimo,
    });
  };

  return (
    <Modal onClose={onCerrar}>
      <h3 className="text-[17px] font-semibold text-ink">{inicial ? "Editar extracto" : "Cargar extracto"}</h3>
      <p className="text-[13px] text-muted mt-1.5">Ciclo {etiquetaCiclo(ciclo)}. Copia los valores tal como los dice el banco.</p>

      <span className={etiqueta}>Tarjeta</span>
      <div className="flex gap-1.5 mt-1.5">
        {(["principal", "respaldo", "otra"] as const).map((o) => (
          <button
            key={o}
            disabled={inicial !== null && o !== opcion}
            onClick={() => elegir(o)}
            className={`flex-1 text-[13px] rounded-lg px-2 py-2 border cursor-pointer disabled:opacity-40 disabled:cursor-default ${
              o === opcion ? "bg-ink text-white border-ink" : "bg-surface text-ink border-line"
            }`}
          >
            {o === "otra" ? "Otra" : NOMBRE_TARJETA[o]}
          </button>
        ))}
      </div>

      {opcion === "otra" && (
        <>
          <label className={etiqueta} htmlFor="ext-4">
            Últimos 4 dígitos
          </label>
          <input
            id="ext-4"
            inputMode="numeric"
            maxLength={4}
            disabled={inicial !== null}
            value={ultimos4}
            onChange={(e) => {
              const d = e.target.value.replace(/\D/g, "").slice(0, 4);
              setUltimos4(d);
              if (!inicial) setNombre(d ? `Tarjeta ·${d}` : "");
            }}
            className={`${campo} num`}
          />
        </>
      )}

      <label className={etiqueta} htmlFor="ext-nombre">
        Nombre
      </label>
      <input id="ext-nombre" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />

      <label className={etiqueta} htmlFor="ext-total">
        Pago total
      </label>
      <input id="ext-total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} className={`${campo} num`} />

      <label className={etiqueta} htmlFor="ext-minimo">
        Pago mínimo
      </label>
      <input id="ext-minimo" inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} className={`${campo} num`} />

      <label className={etiqueta} htmlFor="ext-vence">
        Fecha límite de pago
      </label>
      <input id="ext-vence" type="date" value={vence} onChange={(e) => setVence(e.target.value)} className={campo} />

      <label className={etiqueta} htmlFor="ext-corte">
        Fecha de corte (opcional)
      </label>
      <input id="ext-corte" type="date" value={corte} onChange={(e) => setCorte(e.target.value)} className={campo} />

      {error && (
        <p role="alert" className="text-[13px] text-alerta mt-3">
          {error}
        </p>
      )}

      {confirmandoBorrado ? (
        <div className="mt-4.5">
          <p className="text-[13px] text-ink">Esto borra el extracto y sus abonos.</p>
          <div className="flex gap-2 mt-2.5">
            <Button onClick={() => setConfirmandoBorrado(false)}>Cancelar</Button>
            <Button variant="primary" onClick={onBorrar}>
              Sí, borrar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2 mt-4.5">
          {inicial ? <Button onClick={() => setConfirmandoBorrado(true)}>Borrar</Button> : <Button onClick={onCerrar}>Cancelar</Button>}
          <Button variant="primary" onClick={guardar}>
            Guardar
          </Button>
        </div>
      )}
    </Modal>
  );
}

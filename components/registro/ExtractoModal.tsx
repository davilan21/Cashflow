"use client";

import { useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { cicloPago } from "@/lib/ciclo";
import { etiquetaCiclo, NOMBRE_TARJETA } from "@/lib/labels";
import { claveTarjetaOtra, extractoExistente, validarExtracto, type FormExtracto } from "@/lib/extractos/calculo";
import type { NuevoExtracto } from "@/lib/extractos/queries";
import type { TarjetaExtracto } from "@/lib/types";

type Opcion = FormExtracto["opcion"];

const etiqueta = "block text-[11px] tracking-wider uppercase text-muted font-semibold mt-3.5";
const campo = "w-full border-[1.5px] border-line rounded-lg px-3 py-2.5 text-[15px] text-ink mt-1.5";

const miles = (n: number) => n.toLocaleString("es-CO");

function opcionDe(tarjeta: string): Opcion {
  return tarjeta === "principal" || tarjeta === "respaldo" ? tarjeta : "otra";
}

/** El formulario lleno con un extracto guardado, o vacío para uno nuevo. */
function formDe(e: TarjetaExtracto | null, ciclo: string, opcion: Opcion = "principal"): FormExtracto {
  if (!e) {
    return {
      tarjetaFija: null,
      opcion,
      ultimos4: "",
      nombre: opcion === "otra" ? "" : NOMBRE_TARJETA[opcion],
      total: "",
      minimo: "",
      vence: cicloPago(ciclo),
      corte: "",
    };
  }
  return {
    tarjetaFija: e.tarjeta,
    opcion: opcionDe(e.tarjeta),
    ultimos4: e.tarjeta.replace(/^otra-/, ""),
    nombre: e.nombre,
    total: miles(e.pago_total),
    minimo: miles(e.pago_minimo),
    vence: e.vence,
    corte: e.fecha_corte ?? "",
  };
}

export function ExtractoModal({
  ciclo,
  inicial,
  extractos,
  onGuardar,
  onBorrar,
  onCerrar,
}: {
  ciclo: string;
  /** null = extracto nuevo. */
  inicial: TarjetaExtracto | null;
  /** Todos los extractos: si la tarjeta elegida ya tiene uno en este ciclo, se edita ese. */
  extractos: TarjetaExtracto[];
  onGuardar: (datos: NuevoExtracto) => Promise<void>;
  onBorrar: (id: string) => Promise<void>;
  onCerrar: () => void;
}) {
  const [editando, setEditando] = useState<TarjetaExtracto | null>(
    inicial ?? extractoExistente(extractos, ciclo, "principal") ?? null
  );
  const [form, setForm] = useState<FormExtracto>(() => formDe(editando, ciclo));
  const [error, setError] = useState("");
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false);
  const enviandoRef = useRef(false);
  const [enviando, setEnviando] = useState(false);

  const set = (cambios: Partial<FormExtracto>) => setForm((f) => ({ ...f, ...cambios }));

  // Elegir una tarjeta que ya tiene extracto en este ciclo lo abre para editar, en vez de pisarlo a ciegas.
  const elegir = (o: Opcion, ultimos4 = form.ultimos4) => {
    const clave = o === "otra" ? claveTarjetaOtra(ultimos4) : o;
    const existente = extractoExistente(extractos, ciclo, clave) ?? null;
    setEditando(existente);
    setForm(existente ? formDe(existente, ciclo) : { ...formDe(null, ciclo, o), ultimos4, nombre: o === "otra" ? (ultimos4 ? `Tarjeta ·${ultimos4}` : "") : NOMBRE_TARJETA[o] });
    setError("");
    setConfirmandoBorrado(false);
  };

  const enviar = async (accion: () => Promise<void>) => {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    try {
      await accion();
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const guardar = () => {
    const r = validarExtracto(form, ciclo);
    if ("error" in r) return setError(r.error);
    void enviar(() => onGuardar(r.datos));
  };

  return (
    <Modal onClose={onCerrar}>
      <h3 className="text-[17px] font-semibold text-ink">{editando ? "Editar extracto" : "Cargar extracto"}</h3>
      <p className="text-[13px] text-muted mt-1.5">Ciclo {etiquetaCiclo(ciclo)}. Copia los valores tal como los dice el banco.</p>

      <span className={etiqueta}>Tarjeta</span>
      <div className="flex gap-1.5 mt-1.5">
        {(["principal", "respaldo", "otra"] as const).map((o) => (
          <button
            key={o}
            disabled={inicial !== null && o !== form.opcion}
            onClick={() => elegir(o)}
            className={`flex-1 text-[13px] rounded-lg px-2 py-2 border cursor-pointer disabled:opacity-40 disabled:cursor-default ${
              o === form.opcion ? "bg-ink text-white border-ink" : "bg-surface text-ink border-line"
            }`}
          >
            {o === "otra" ? "Otra" : NOMBRE_TARJETA[o]}
          </button>
        ))}
      </div>

      {form.opcion === "otra" && (
        <>
          <label className={etiqueta} htmlFor="ext-4">
            Últimos 4 dígitos
          </label>
          <input
            id="ext-4"
            inputMode="numeric"
            maxLength={4}
            disabled={editando !== null}
            value={editando ? editando.tarjeta.replace(/^otra-/, "") : form.ultimos4}
            onChange={(e) => {
              const d = e.target.value.replace(/\D/g, "").slice(0, 4);
              if (d.length === 4) elegir("otra", d);
              else set({ ultimos4: d, nombre: d ? `Tarjeta ·${d}` : "" });
            }}
            className={`${campo} num`}
          />
        </>
      )}

      <label className={etiqueta} htmlFor="ext-nombre">
        Nombre
      </label>
      <input id="ext-nombre" maxLength={60} value={form.nombre} onChange={(e) => set({ nombre: e.target.value })} className={campo} />

      <label className={etiqueta} htmlFor="ext-total">
        Pago total
      </label>
      <input id="ext-total" inputMode="decimal" value={form.total} onChange={(e) => set({ total: e.target.value })} className={`${campo} num`} />

      <label className={etiqueta} htmlFor="ext-minimo">
        Pago mínimo
      </label>
      <input id="ext-minimo" inputMode="decimal" value={form.minimo} onChange={(e) => set({ minimo: e.target.value })} className={`${campo} num`} />

      <label className={etiqueta} htmlFor="ext-vence">
        Fecha límite de pago
      </label>
      <input id="ext-vence" type="date" value={form.vence} onChange={(e) => set({ vence: e.target.value })} className={campo} />

      <label className={etiqueta} htmlFor="ext-corte">
        Fecha de corte (opcional)
      </label>
      <input id="ext-corte" type="date" value={form.corte} onChange={(e) => set({ corte: e.target.value })} className={campo} />

      {error && (
        <p role="alert" className="text-[13px] text-alerta mt-3">
          {error}
        </p>
      )}

      {confirmandoBorrado && editando ? (
        <div className="mt-4.5">
          <p className="text-[13px] text-ink">Esto borra el extracto y sus abonos.</p>
          <div className="flex gap-2 mt-2.5">
            <Button onClick={() => setConfirmandoBorrado(false)}>Cancelar</Button>
            <Button variant="primary" disabled={enviando} onClick={() => void enviar(() => onBorrar(editando.id))}>
              Sí, borrar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2 mt-4.5">
          {editando ? <Button onClick={() => setConfirmandoBorrado(true)}>Borrar</Button> : <Button onClick={onCerrar}>Cancelar</Button>}
          <Button variant="primary" disabled={enviando} onClick={guardar}>
            {enviando ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      )}
    </Modal>
  );
}

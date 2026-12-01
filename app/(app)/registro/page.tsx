import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listarGastos, listarCategorias, obtenerSettings, obtenerMiCuenta, listarMiembros } from "@/lib/supabase/queries";
import { listarAbonos, listarExtractos } from "@/lib/extractos/queries";
import { RegistroClient } from "@/components/registro/RegistroClient";

export default async function RegistroPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [cuentaRes, gastosRes, categoriasRes, settingsRes, miembrosRes, extractosRes, abonosRes] = await Promise.all([
    obtenerMiCuenta(supabase, user.id),
    listarGastos(supabase),
    listarCategorias(supabase),
    obtenerSettings(supabase),
    listarMiembros(supabase),
    listarExtractos(supabase),
    listarAbonos(supabase),
  ]);

  const cuentaId = cuentaRes.data;

  // Nunca asumir "base vacía" ante un error de lectura: si algo falló (incluida
  // la cuenta), la pantalla entra en modo de solo lectura y ofrece reintentar.
  const lecturaFallida = Boolean(
    cuentaRes.error ||
      !cuentaId ||
      gastosRes.error ||
      categoriasRes.error ||
      settingsRes.error ||
      miembrosRes.error ||
      extractosRes.error ||
      abonosRes.error
  );

  return (
    <div className="max-w-xl mx-auto">
      <Suspense>
        <RegistroClient
          userId={user.id}
          cuentaId={cuentaId ?? ""}
          gastosIniciales={lecturaFallida ? [] : gastosRes.data ?? []}
          categorias={lecturaFallida ? [] : categoriasRes.data ?? []}
          settingsIniciales={
            lecturaFallida || !settingsRes.data
              ? { cuenta_id: cuentaId ?? "", tope_ciclo: 4_000_000, tope_quincena: 2_000_000, dia_corte: 15, dia_pago: 30, updated_at: "" }
              : settingsRes.data
          }
          miembros={lecturaFallida ? [] : miembrosRes.data ?? []}
          extractosIniciales={lecturaFallida ? [] : extractosRes.data ?? []}
          abonosIniciales={lecturaFallida ? [] : abonosRes.data ?? []}
          lecturaFallida={lecturaFallida}
        />
      </Suspense>
    </div>
  );
}

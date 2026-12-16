import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import NavbarAdmin from "@/src/components/navbar";
import Asideadmin from "@/src/components/asideadmin";
import FooterDashboard from "@/src/components/footeradmin";
import { poppins, sofia } from "@/src/lib/fonts";
import { useAuth } from "@/src/context";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

const COLOR = {
  pendiente: "#E8B43A",
  confirmado: "#6FC9A8",
  en_preparacion: "#C9A86F",
  listo: "#6FA8C9",
  entregado: "#9B9B9B",
  cancelado: "#FF6F7D",
};
const ETIQUETA = {
  pendiente: "Pendiente",
  confirmado: "Confirmado",
  en_preparacion: "En preparación",
  listo: "Listo",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

// Las fechas de entrega se guardan a medianoche UTC. Sin timeZone: "UTC"
// se verían un día antes para quien esté en Guadalajara.
const fU = (d) => (d ? new Date(d).toLocaleDateString("es-MX", { timeZone: "UTC" }) : "—");

export default function PedidosPostresList() {
  const { userToken } = useAuth();
  const [docs, setDocs] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [q, setQ] = useState("");
  const [fEstado, setFEstado] = useState("");
  const [fOrigen, setFOrigen] = useState("");

  useEffect(() => {
    if (!userToken) return;
    fetch(`${API_BASE}/postrePedidos`, { headers: { Authorization: `Bearer ${userToken}` } })
      .then((r) => r.json())
      .then((j) => setDocs(j.data || []))
      .catch(console.error)
      .finally(() => setCargando(false));
  }, [userToken]);

  const filtrados = useMemo(
    () =>
      docs.filter((c) => {
        const t = q.trim().toLowerCase();
        if (
          t &&
          !(c.cliente?.nombre || "").toLowerCase().includes(t) &&
          !(c.numeroOrden || "").toLowerCase().includes(t) &&
          !(c.cliente?.telefono || "").includes(t)
        )
          return false;
        if (fEstado && c.estado !== fEstado) return false;
        if (fOrigen && (c.origen || "web") !== fOrigen) return false;
        return true;
      }),
    [docs, q, fEstado, fOrigen]
  );

  const hoyISO = new Date().toISOString().slice(0, 10);
  const entregasHoy = docs.filter(
    (c) =>
      c.estado !== "cancelado" &&
      c.fechaEntrega &&
      new Date(c.fechaEntrega).toISOString().slice(0, 10) === hoyISO
  );

  // Dinero que todavía no entra: sirve para saber con qué cobros hay que
  // ir al día, sobre todo en temporada.
  const porCobrar = docs
    .filter((c) => c.estado !== "cancelado" && c.estadoPago !== "paid")
    .reduce((a, c) => a + (Number(c.total) || 0) - (Number(c.anticipo?.monto) || 0), 0);

  return (
    <div className={`text-text ${poppins.className}`}>
      <NavbarAdmin className="fixed top-0 w-full z-50" />
      <div className="flex flex-row mt-16">
        <Asideadmin />
        <main className="flex-grow w-full max-w-screen-xl mx-auto px-4 md:px-8 pb-24 md:pb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <h1 className={`text-4xl ${sofia.className}`}>Pedidos de postres</h1>
            <Link
              href="/dashboard/pedidos-postres/nuevo"
              className="px-5 py-2.5 rounded-full text-sm font-semibold text-white"
              style={{ background: "var(--burdeos, #540027)" }}
            >
              + Agendar pedido
            </Link>
          </div>

          {porCobrar > 0 && (
            <p className="mb-4 text-sm bg-amber-50 border border-amber-200 rounded px-4 py-2">
              Por cobrar: <b>${porCobrar.toLocaleString("es-MX")} MXN</b> en pedidos todavía no liquidados.
            </p>
          )}

          <div className="flex flex-wrap gap-2 mb-4">
            <input
              className="border rounded px-3 py-2 text-sm flex-grow min-w-[200px]"
              placeholder="Buscar por nombre, teléfono o # orden…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select className="border rounded px-3 py-2 text-sm" value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
              <option value="">Todos los estados</option>
              {Object.entries(ETIQUETA).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select className="border rounded px-3 py-2 text-sm" value={fOrigen} onChange={(e) => setFOrigen(e.target.value)}>
              <option value="">Todos los orígenes</option>
              <option value="web">De la página</option>
              <option value="manual">Encargados directo</option>
            </select>
            <button
              onClick={() =>
                entregasHoy.length &&
                window.open(`/dashboard/postres/imprimir?ids=${entregasHoy.map((c) => c._id).join(",")}`, "_blank")
              }
              disabled={!entregasHoy.length}
              className="px-4 py-2 rounded-full text-sm font-semibold text-white disabled:opacity-40"
              style={{ background: "var(--rosa, #D96A8A)" }}
              title="Imprime los pedidos con entrega hoy"
            >
              🖨️ Entregas de hoy ({entregasHoy.length})
            </button>
          </div>

          {cargando ? (
            <p className="text-gray-400">Cargando…</p>
          ) : filtrados.length === 0 ? (
            <div className="bg-white shadow rounded p-8 text-center text-gray-400">
              Sin pedidos todavía.
            </div>
          ) : (
            <div className="shadow-md rounded-lg overflow-x-auto bg-white">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase border-b border-secondary">
                  <tr>
                    <th className="px-4 py-3"># Orden</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Entrega</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Pago</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((c) => {
                    const abonado = Number(c.anticipo?.monto) || 0;
                    const saldo = Math.round(((Number(c.total) || 0) - abonado) * 100) / 100;
                    return (
                      <tr key={c._id} className="border-b border-secondary">
                        <td className="px-4 py-3 font-mono text-xs">
                          {c.numeroOrden || "—"}
                          {c.origen === "manual" && (
                            <div className="text-[10px] text-gray-400 font-sans">encargo directo</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium">
                          <div>{c.cliente?.nombre}</div>
                          <div className="text-xs text-gray-400">{c.cliente?.telefono}</div>
                        </td>
                        <td className="px-4 py-3">
                          {fU(c.fechaEntrega)}
                          <div className="text-xs text-gray-400">
                            {c.horaEntrega} · {c.tipoEntrega === "envio" ? "Envío" : "Recoge"}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          ${Number(c.total || 0).toLocaleString("es-MX")}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {c.estadoPago === "paid" ? (
                            <span className="text-emerald-600 font-semibold">Pagado</span>
                          ) : saldo > 0 ? (
                            <span className="text-amber-600 font-semibold">
                              Debe ${saldo.toLocaleString("es-MX")}
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="text-xs font-semibold px-2 py-0.5 rounded"
                            style={{
                              background: (COLOR[c.estado] || "#999") + "22",
                              color: COLOR[c.estado] || "#666",
                            }}
                          >
                            {ETIQUETA[c.estado] || c.estado}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-3">
                            <Link
                              href={`/dashboard/pedidos-postres/${c._id}`}
                              className="text-accent hover:underline text-xs font-semibold"
                            >
                              Ver
                            </Link>
                            <a
                              href={`/dashboard/postres/imprimir?ids=${c._id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold hover:underline"
                              style={{ color: "var(--burdeos, #540027)" }}
                              title="Imprimir"
                            >
                              🖨️
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>
      <FooterDashboard />
    </div>
  );
}

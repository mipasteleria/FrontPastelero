import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import Swal from "sweetalert2";
import NavbarAdmin from "@/src/components/navbar";
import Asideadmin from "@/src/components/asideadmin";
import FooterDashboard from "@/src/components/footeradmin";
import { poppins, sofia } from "@/src/lib/fonts";
import { useAuth } from "@/src/context";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

const HORAS = [];
for (let h = 9; h <= 19; h++) {
  HORAS.push(`${String(h).padStart(2, "0")}:00`);
  if (h !== 19) HORAS.push(`${String(h).padStart(2, "0")}:30`);
}

const money = (n) => `$${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString("es-MX")}`;

export default function NuevoPedidoPostre() {
  const { userToken } = useAuth();
  const router = useRouter();

  const [catalogo, setCatalogo] = useState([]);
  const [cargandoCat, setCargandoCat] = useState(true);
  const [guardando, setGuardando] = useState(false);

  const [cliente, setCliente] = useState({ nombre: "", telefono: "", email: "" });
  // Cada renglón: { postreId, cantidad, precioUnitario }. El precio arranca
  // con el del catálogo pero se puede ajustar.
  const [lineas, setLineas] = useState([{ postreId: "", cantidad: 1, precioUnitario: "" }]);
  const [entrega, setEntrega] = useState({
    tipoEntrega: "recogida",
    fechaEntrega: "",
    horaEntrega: "12:00",
    costoEnvio: "",
  });
  const [direccion, setDireccion] = useState({ calleNumero: "", colonia: "", municipio: "", referencias: "" });
  const [pago, setPago] = useState({ anticipoMonto: "", anticipoMetodo: "efectivo" });
  const [notas, setNotas] = useState("");

  useEffect(() => {
    if (!userToken) return;
    fetch(`${API_BASE}/postres`, { headers: { Authorization: `Bearer ${userToken}` } })
      .then((r) => r.json())
      .then((j) => setCatalogo((j.data || []).filter((p) => p.activo !== false)))
      .catch(console.error)
      .finally(() => setCargandoCat(false));
  }, [userToken]);

  const porId = useMemo(() => new Map(catalogo.map((p) => [String(p._id), p])), [catalogo]);

  const subtotal = lineas.reduce((a, l) => {
    const p = porId.get(String(l.postreId));
    if (!p) return a;
    const precio = l.precioUnitario === "" ? Number(p.precio) : Number(l.precioUnitario);
    return a + (Number(precio) || 0) * (Number(l.cantidad) || 0);
  }, 0);
  const envio = entrega.tipoEntrega === "envio" ? Number(entrega.costoEnvio) || 0 : 0;
  const total = Math.round((subtotal + envio) * 100) / 100;
  const anticipo = Math.min(Number(pago.anticipoMonto) || 0, total);
  const saldo = Math.round((total - anticipo) * 100) / 100;

  const setLinea = (i, campo, valor) =>
    setLineas((p) => p.map((l, k) => (k === i ? { ...l, [campo]: valor } : l)));

  const guardar = async (e) => {
    e.preventDefault();
    const items = lineas
      .filter((l) => l.postreId && Number(l.cantidad) > 0)
      .map((l) => ({
        postreId: l.postreId,
        cantidad: Number(l.cantidad),
        ...(l.precioUnitario !== "" ? { precioUnitario: Number(l.precioUnitario) } : {}),
      }));

    if (!items.length) {
      return Swal.fire({ icon: "warning", text: "Agrega al menos un postre.", background: "#fff1f2", color: "#540027" });
    }

    setGuardando(true);
    try {
      const r = await fetch(`${API_BASE}/postrePedidos/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          cliente,
          items,
          tipoEntrega: entrega.tipoEntrega,
          fechaEntrega: entrega.fechaEntrega,
          horaEntrega: entrega.horaEntrega,
          costoEnvio: envio,
          direccionEnvio: entrega.tipoEntrega === "envio" ? direccion : undefined,
          notas,
          anticipoMonto: anticipo,
          anticipoMetodo: anticipo > 0 ? pago.anticipoMetodo : "",
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || "No se pudo agendar");

      await Swal.fire({
        icon: "success",
        title: "Pedido agendado",
        html: `Orden <b>${j.data?.numeroOrden}</b> · ya aparece en tu agenda.`,
        background: "#fff1f2",
        color: "#540027",
        confirmButtonColor: "#540027",
        confirmButtonText: "Ver el pedido",
      });
      router.push(`/dashboard/pedidos-postres/${j.data._id}`);
    } catch (err) {
      Swal.fire({ icon: "error", title: "No se agendó", text: err.message, background: "#fff1f2", color: "#540027" });
    } finally {
      setGuardando(false);
    }
  };

  const inputCls = "border rounded px-3 py-2 text-sm w-full";
  const labelCls = "block text-xs font-semibold mb-1 text-gray-600";

  return (
    <div className={`text-text ${poppins.className}`}>
      <NavbarAdmin className="fixed top-0 w-full z-50" />
      <div className="flex flex-row mt-16">
        <Asideadmin />
        <main className="flex-grow w-full max-w-3xl mx-auto px-4 md:px-8 pb-24 md:pb-8">
          <h1 className={`text-4xl py-4 ${sofia.className}`}>Agendar pedido</h1>
          <p className="text-sm text-gray-500 mb-6">
            Para los encargos que te hacen directo por WhatsApp, teléfono o en persona.
            Al guardarlo aparece en tu agenda y puedes mandarle el comprobante a la clienta.
          </p>

          <form onSubmit={guardar} className="space-y-6">
            {/* ── Quién encarga ── */}
            <section className="bg-white shadow rounded-lg p-5">
              <h2 className="font-semibold mb-3">¿Quién lo encarga?</h2>
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>Nombre *</label>
                  <input required className={inputCls} value={cliente.nombre}
                    onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Teléfono *</label>
                  <input required className={inputCls} value={cliente.telefono}
                    onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Correo (opcional)</label>
                  <input type="email" className={inputCls} value={cliente.email}
                    onChange={(e) => setCliente({ ...cliente, email: e.target.value })} />
                </div>
              </div>
            </section>

            {/* ── Qué lleva ── */}
            <section className="bg-white shadow rounded-lg p-5">
              <h2 className="font-semibold mb-3">¿Qué lleva?</h2>
              {cargandoCat ? (
                <p className="text-sm text-gray-400">Cargando el catálogo…</p>
              ) : (
                <div className="space-y-3">
                  {lineas.map((l, i) => {
                    const p = porId.get(String(l.postreId));
                    return (
                      <div key={i} className="flex flex-wrap gap-2 items-end">
                        <div className="flex-grow min-w-[180px]">
                          {i === 0 && <label className={labelCls}>Postre</label>}
                          <select className={inputCls} value={l.postreId}
                            onChange={(e) => setLinea(i, "postreId", e.target.value)}>
                            <option value="">Elige un postre…</option>
                            {catalogo.map((c) => (
                              <option key={c._id} value={c._id}>
                                {c.nombre} — {money(c.precio)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="w-24">
                          {i === 0 && <label className={labelCls}>Cantidad</label>}
                          <input type="number" min="1" step="any" className={inputCls} value={l.cantidad}
                            onChange={(e) => setLinea(i, "cantidad", e.target.value)} />
                        </div>
                        <div className="w-32">
                          {i === 0 && <label className={labelCls}>Precio c/u</label>}
                          <input type="number" min="0" step="any" className={inputCls}
                            placeholder={p ? String(p.precio) : "—"}
                            value={l.precioUnitario}
                            onChange={(e) => setLinea(i, "precioUnitario", e.target.value)} />
                        </div>
                        <button type="button"
                          onClick={() => setLineas((prev) => prev.filter((_, k) => k !== i))}
                          disabled={lineas.length === 1}
                          className="text-red-400 text-sm px-2 py-2 disabled:opacity-30"
                          title="Quitar este renglón">
                          ✕
                        </button>
                      </div>
                    );
                  })}
                  <button type="button"
                    onClick={() => setLineas((p) => [...p, { postreId: "", cantidad: 1, precioUnitario: "" }])}
                    className="text-sm font-semibold hover:underline"
                    style={{ color: "var(--burdeos, #540027)" }}>
                    + Agregar otro postre
                  </button>
                  <p className="text-xs text-gray-400">
                    El precio se llena solo con el del catálogo. Cámbialo solo si le diste otro.
                  </p>
                </div>
              )}
            </section>

            {/* ── Cuándo y cómo ── */}
            <section className="bg-white shadow rounded-lg p-5">
              <h2 className="font-semibold mb-3">¿Cuándo lo entregas?</h2>
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>Fecha *</label>
                  <input required type="date" className={inputCls} value={entrega.fechaEntrega}
                    onChange={(e) => setEntrega({ ...entrega, fechaEntrega: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Hora *</label>
                  <select className={inputCls} value={entrega.horaEntrega}
                    onChange={(e) => setEntrega({ ...entrega, horaEntrega: e.target.value })}>
                    {HORAS.map((h) => <option key={h}>{h}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Entrega</label>
                  <select className={inputCls} value={entrega.tipoEntrega}
                    onChange={(e) => setEntrega({ ...entrega, tipoEntrega: e.target.value })}>
                    <option value="recogida">Lo recoge</option>
                    <option value="envio">Se lo llevas</option>
                  </select>
                </div>
              </div>

              {entrega.tipoEntrega === "envio" && (
                <div className="grid md:grid-cols-2 gap-3 mt-3 pt-3 border-t">
                  <div>
                    <label className={labelCls}>Calle y número</label>
                    <input className={inputCls} value={direccion.calleNumero}
                      onChange={(e) => setDireccion({ ...direccion, calleNumero: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>Colonia</label>
                    <input className={inputCls} value={direccion.colonia}
                      onChange={(e) => setDireccion({ ...direccion, colonia: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>Municipio</label>
                    <input className={inputCls} value={direccion.municipio}
                      onChange={(e) => setDireccion({ ...direccion, municipio: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>Costo del envío</label>
                    <input type="number" min="0" step="any" className={inputCls} value={entrega.costoEnvio}
                      onChange={(e) => setEntrega({ ...entrega, costoEnvio: e.target.value })} />
                  </div>
                  <div className="md:col-span-2">
                    <label className={labelCls}>Referencias</label>
                    <input className={inputCls} value={direccion.referencias}
                      onChange={(e) => setDireccion({ ...direccion, referencias: e.target.value })} />
                  </div>
                </div>
              )}
            </section>

            {/* ── Pago ── */}
            <section className="bg-white shadow rounded-lg p-5">
              <h2 className="font-semibold mb-3">¿Te pagó algo?</h2>
              <div className="grid md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className={labelCls}>Anticipo recibido</label>
                  <input type="number" min="0" step="any" className={inputCls} placeholder="0"
                    value={pago.anticipoMonto}
                    onChange={(e) => setPago({ ...pago, anticipoMonto: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>¿Con qué pagó?</label>
                  <select className={inputCls} value={pago.anticipoMetodo} disabled={anticipo <= 0}
                    onChange={(e) => setPago({ ...pago, anticipoMetodo: e.target.value })}>
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                    <option value="terminal">Terminal</option>
                  </select>
                </div>
                <button type="button"
                  onClick={() => setPago({ ...pago, anticipoMonto: String(total) })}
                  disabled={!total}
                  className="text-sm font-semibold hover:underline text-left disabled:opacity-30"
                  style={{ color: "var(--burdeos, #540027)" }}>
                  Pagó todo ({money(total)})
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-2">
                Déjalo en blanco si te paga al entregar. Después lo registras desde el pedido.
              </p>
            </section>

            {/* ── Notas ── */}
            <section className="bg-white shadow rounded-lg p-5">
              <label className={labelCls}>Notas del pedido (alergias, decoración, quién recoge…)</label>
              <textarea rows={3} maxLength={500} className={inputCls} value={notas}
                onChange={(e) => setNotas(e.target.value)} />
            </section>

            {/* ── Resumen pegado abajo ── */}
            <div className="sticky bottom-0 bg-white shadow-lg rounded-lg p-4 border">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                  <div>Productos: <b>{money(subtotal)}</b>{envio > 0 && <> · Envío: <b>{money(envio)}</b></>}</div>
                  <div className="text-lg font-semibold">Total: {money(total)}</div>
                  {anticipo > 0 && (
                    <div className="text-xs text-gray-500">
                      Anticipo {money(anticipo)} · queda por cobrar <b>{money(saldo)}</b>
                    </div>
                  )}
                </div>
                <button type="submit" disabled={guardando || !total}
                  className="px-6 py-3 rounded-full text-sm font-semibold text-white disabled:opacity-40"
                  style={{ background: "var(--burdeos, #540027)" }}>
                  {guardando ? "Agendando…" : "Agendar pedido"}
                </button>
              </div>
            </div>
          </form>
        </main>
      </div>
      <FooterDashboard />
    </div>
  );
}

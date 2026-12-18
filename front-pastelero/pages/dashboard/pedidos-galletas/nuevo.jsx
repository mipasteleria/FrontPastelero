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

const TAMANOS = [
  ["6", "Caja de 6"],
  ["12", "Caja de 12"],
  ["suelta", "Galletas sueltas"],
];

const cajaVacia = () => ({ tamano: "12", items: [{ saborSlug: "", cantidad: 1, precioUnitario: "" }] });

/**
 * Misma pantalla para agendar y para corregir un encargo de galletas.
 * Con ?editar=<id> carga el pedido y lo guarda con PUT.
 */
export default function NuevoPedidoGalletas() {
  const { userToken } = useAuth();
  const router = useRouter();
  const editarId = router.query.editar || "";
  const editando = Boolean(editarId);

  const [sabores, setSabores] = useState([]);
  const [cargandoCat, setCargandoCat] = useState(true);
  const [cargandoPedido, setCargandoPedido] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [abonado, setAbonado] = useState(0);
  const [bloqueado, setBloqueado] = useState("");

  const [cliente, setCliente] = useState({ nombre: "", telefono: "", email: "" });
  const [cajas, setCajas] = useState([cajaVacia()]);
  const [entrega, setEntrega] = useState({
    tipoEntrega: "recogida", fechaEntrega: "", horaEntrega: "12:00", costoEnvio: "",
  });
  const [direccion, setDireccion] = useState({ calleNumero: "", colonia: "", municipio: "", referencias: "" });
  const [pago, setPago] = useState({ anticipoMonto: "", anticipoMetodo: "efectivo" });
  const [notas, setNotas] = useState("");

  useEffect(() => {
    if (!userToken) return;
    fetch(`${API_BASE}/galletaSabores`, { headers: { Authorization: `Bearer ${userToken}` } })
      .then((r) => r.json())
      .then((j) => setSabores((j.data || []).filter((s) => s.activo !== false)))
      .catch(console.error)
      .finally(() => setCargandoCat(false));
  }, [userToken]);

  useEffect(() => {
    if (!userToken || !editarId) return;
    setCargandoPedido(true);
    fetch(`${API_BASE}/galletaPedidos/${editarId}`, { headers: { Authorization: `Bearer ${userToken}` } })
      .then((r) => r.json())
      .then((j) => {
        const p = j.data;
        if (!p) throw new Error("No se encontró el pedido");

        // Un pedido de la página ya pasó por Stripe: sus galletas y precios
        // no se pueden mover sin que el total deje de cuadrar con lo cobrado.
        if (p.origen !== "manual") {
          setBloqueado("Este pedido se pagó en la página, así que las galletas y los precios no se pueden cambiar aquí. Sí puedes corregir la entrega, la dirección y las notas.");
        }

        setCliente({
          nombre: p.cliente?.nombre || "",
          telefono: p.cliente?.telefono || "",
          email: p.cliente?.email || "",
        });
        setCajas(
          (p.cajas || []).map((c) => ({
            tamano: String(c.tamano),
            items: (c.items || []).map((it) => ({
              saborSlug: it.saborSlug,
              cantidad: it.cantidad,
              precioUnitario: String(it.precioUnitario ?? ""),
            })),
          }))
        );
        setEntrega({
          tipoEntrega: p.tipoEntrega || "recogida",
          // En UTC: la fecha se guarda a medianoche y en Guadalajara el
          // toISOString local la correría un día hacia atrás.
          fechaEntrega: p.fechaEntrega ? new Date(p.fechaEntrega).toISOString().slice(0, 10) : "",
          horaEntrega: p.horaEntrega || "12:00",
          costoEnvio: String(p.costoEnvio || ""),
        });
        setDireccion({
          calleNumero: p.direccionEnvio?.calleNumero || "",
          colonia: p.direccionEnvio?.colonia || "",
          municipio: p.direccionEnvio?.municipio || "",
          referencias: p.direccionEnvio?.referencias || "",
        });
        setNotas(p.notas || "");
        setAbonado(Number(p.anticipo?.monto) || 0);
      })
      .catch((e) =>
        Swal.fire({ icon: "error", title: "No se pudo abrir el pedido", text: e.message, background: "#fff1f2", color: "#540027" })
      )
      .finally(() => setCargandoPedido(false));
  }, [userToken, editarId]);

  const porSlug = useMemo(() => new Map(sabores.map((s) => [s.slug, s])), [sabores]);

  const precioDe = (it) => {
    const s = porSlug.get(it.saborSlug);
    if (!s) return 0;
    return it.precioUnitario === "" ? Number(s.precio) : Number(it.precioUnitario) || 0;
  };
  const piezasDe = (caja) => caja.items.reduce((a, it) => a + (Number(it.cantidad) || 0), 0);
  const subtotalDe = (caja) => caja.items.reduce((a, it) => a + precioDe(it) * (Number(it.cantidad) || 0), 0);

  const subtotal = cajas.reduce((a, c) => a + subtotalDe(c), 0);
  const envio = entrega.tipoEntrega === "envio" ? Number(entrega.costoEnvio) || 0 : 0;
  const total = Math.round((subtotal + envio) * 100) / 100;
  const anticipo = editando ? abonado : Math.min(Number(pago.anticipoMonto) || 0, total);
  const saldo = Math.round((total - anticipo) * 100) / 100;

  // Avisos de tamaño en vivo: una caja de 6 con 5 galletas la rechazaría el
  // servidor, y es mejor verlo mientras se captura que al guardar.
  const avisoCaja = (caja) => {
    const piezas = piezasDe(caja);
    if (caja.tamano === "suelta") return piezas < 1 ? "Agrega al menos una galleta" : "";
    const n = Number(caja.tamano);
    if (piezas === n) return "";
    return piezas < n ? `Faltan ${n - piezas} para la caja de ${n}` : `Sobran ${piezas - n} para la caja de ${n}`;
  };
  const hayAviso = cajas.some((c) => avisoCaja(c));

  // Lo que ya está comprometido en esta captura, para avisar del stock sin
  // tener que esperar la respuesta del servidor.
  const pedidoPorSabor = useMemo(() => {
    const m = {};
    cajas.forEach((c) => c.items.forEach((it) => {
      if (it.saborSlug) m[it.saborSlug] = (m[it.saborSlug] || 0) + (Number(it.cantidad) || 0);
    }));
    return m;
  }, [cajas]);
  const faltantes = Object.entries(pedidoPorSabor)
    .map(([slug, n]) => {
      const s = porSlug.get(slug);
      // Al corregir, el stock del catálogo ya tiene descontado este pedido,
      // así que un aviso aquí sería falsa alarma.
      if (!s || editando || s.stock >= n) return null;
      return { nombre: s.nombre, faltan: n - s.stock };
    })
    .filter(Boolean);

  const setCaja = (i, campo, valor) =>
    setCajas((p) => p.map((c, k) => (k === i ? { ...c, [campo]: valor } : c)));
  const setItem = (ci, ii, campo, valor) =>
    setCajas((p) => p.map((c, k) => (k === ci
      ? { ...c, items: c.items.map((it, m) => (m === ii ? { ...it, [campo]: valor } : it)) }
      : c)));

  const guardar = async (e) => {
    e.preventDefault();
    const cajasBody = cajas.map((c) => ({
      tamano: c.tamano,
      items: c.items
        .filter((it) => it.saborSlug && Number(it.cantidad) > 0)
        .map((it) => ({
          saborSlug: it.saborSlug,
          cantidad: Number(it.cantidad),
          ...(it.precioUnitario !== "" ? { precioUnitario: Number(it.precioUnitario) } : {}),
        })),
    })).filter((c) => c.items.length);

    if (!cajasBody.length) {
      return Swal.fire({ icon: "warning", text: "Agrega al menos una galleta.", background: "#fff1f2", color: "#540027" });
    }

    const comun = {
      cliente,
      tipoEntrega: entrega.tipoEntrega,
      fechaEntrega: entrega.fechaEntrega,
      horaEntrega: entrega.horaEntrega,
      costoEnvio: envio,
      direccionEnvio: entrega.tipoEntrega === "envio" ? direccion : undefined,
      notas,
    };

    setGuardando(true);
    try {
      const r = await fetch(
        editando ? `${API_BASE}/galletaPedidos/${editarId}` : `${API_BASE}/galletaPedidos/manual`,
        {
          method: editando ? "PUT" : "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
          body: JSON.stringify(
            editando
              ? { ...comun, ...(bloqueado ? {} : { cajas: cajasBody }) }
              : {
                  ...comun,
                  cajas: cajasBody,
                  anticipoMonto: anticipo,
                  anticipoMetodo: anticipo > 0 ? pago.anticipoMetodo : "",
                }
          ),
        }
      );
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || (editando ? "No se pudo corregir" : "No se pudo agendar"));

      const faltan = (j.faltantes || [])
        .map((f) => `${f.faltan} de ${f.nombre}`)
        .join(", ");
      const devolver = editando && j.saldo < 0 ? Math.abs(j.saldo) : 0;

      await Swal.fire({
        icon: "success",
        title: editando ? "Pedido corregido" : "Pedido agendado",
        html:
          `Orden <b>${j.data?.numeroOrden}</b> · ${editando
            ? "la agenda y el comprobante ya muestran el cambio."
            : "ya aparece en tu agenda."}` +
          (faltan ? `<br><br>⚠️ <b>Ojo:</b> te faltan ${faltan}. El pedido quedó agendado de todos modos.` : "") +
          (devolver ? `<br><br><b>Ojo:</b> con la corrección te pagó ${money(devolver)} de más. El comprobante ya se lo dice.` : ""),
        background: "#fff1f2",
        color: "#540027",
        confirmButtonColor: "#540027",
        confirmButtonText: "Ver el pedido",
      });
      router.push(`/dashboard/pedidos-galletas/${j.data._id}`);
    } catch (err) {
      Swal.fire({
        icon: "error",
        title: editando ? "No se guardó el cambio" : "No se agendó",
        text: err.message, background: "#fff1f2", color: "#540027",
      });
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
          <h1 className={`text-4xl py-4 ${sofia.className}`}>
            {editando ? "Corregir pedido de galletas" : "Agendar pedido de galletas"}
          </h1>
          <p className="text-sm text-gray-500 mb-6">
            {editando
              ? "Cambia lo que haya quedado mal. El enlace del comprobante es el mismo, así que si ya se lo mandaste a la clienta, ella verá la corrección sin que le mandes nada nuevo."
              : "Para los encargos que te hacen directo por WhatsApp, teléfono o en persona. Al guardarlo entra a tu agenda, descuenta del inventario y puedes mandarle el comprobante a la clienta."}
          </p>

          {bloqueado && (
            <p className="text-sm mb-6 p-3 rounded border"
               style={{ background: "#FFFBEB", borderColor: "#FCD34D", color: "#92400E" }}>
              {bloqueado}
            </p>
          )}
          {cargandoPedido && <p className="text-sm text-gray-400 mb-4">Cargando el pedido…</p>}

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
            <section className="bg-white shadow rounded-lg p-5" style={bloqueado ? { opacity: 0.6 } : undefined}>
              <h2 className="font-semibold mb-3">¿Qué lleva?</h2>
              <fieldset disabled={Boolean(bloqueado)}>
                {cargandoCat ? (
                  <p className="text-sm text-gray-400">Cargando los sabores…</p>
                ) : (
                  <div className="space-y-4">
                    {cajas.map((caja, ci) => {
                      const aviso = avisoCaja(caja);
                      return (
                        <div key={ci} className="border rounded-lg p-3">
                          <div className="flex flex-wrap gap-2 items-center justify-between mb-2">
                            <select className="border rounded px-3 py-2 text-sm font-semibold"
                              value={caja.tamano}
                              onChange={(e) => setCaja(ci, "tamano", e.target.value)}>
                              {TAMANOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                            <div className="flex items-center gap-3 text-sm">
                              <span className={aviso ? "font-semibold" : "text-gray-500"}
                                    style={aviso ? { color: "#B45309" } : undefined}>
                                {aviso || `${piezasDe(caja)} galletas · ${money(subtotalDe(caja))}`}
                              </span>
                              <button type="button"
                                onClick={() => setCajas((p) => p.filter((_, k) => k !== ci))}
                                disabled={cajas.length === 1}
                                className="text-red-400 text-sm px-2 disabled:opacity-30"
                                title="Quitar esta caja">✕</button>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {caja.items.map((it, ii) => {
                              const s = porSlug.get(it.saborSlug);
                              return (
                                <div key={ii} className="flex flex-wrap gap-2 items-end">
                                  <div className="flex-grow min-w-[170px]">
                                    {ii === 0 && <label className={labelCls}>Sabor</label>}
                                    <select className={inputCls} value={it.saborSlug}
                                      onChange={(e) => setItem(ci, ii, "saborSlug", e.target.value)}>
                                      <option value="">Elige un sabor…</option>
                                      {sabores.map((sb) => (
                                        <option key={sb.slug} value={sb.slug}>
                                          {sb.nombre} — {money(sb.precio)} ({sb.stock} en stock)
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="w-24">
                                    {ii === 0 && <label className={labelCls}>Piezas</label>}
                                    <input type="number" min="1" step="1" className={inputCls} value={it.cantidad}
                                      onChange={(e) => setItem(ci, ii, "cantidad", e.target.value)} />
                                  </div>
                                  <div className="w-28">
                                    {ii === 0 && <label className={labelCls}>Precio c/u</label>}
                                    <input type="number" min="0" step="any" className={inputCls}
                                      placeholder={s ? String(s.precio) : "—"}
                                      value={it.precioUnitario}
                                      onChange={(e) => setItem(ci, ii, "precioUnitario", e.target.value)} />
                                  </div>
                                  <button type="button"
                                    onClick={() => setCajas((p) => p.map((c, k) => (k === ci
                                      ? { ...c, items: c.items.filter((_, m) => m !== ii) } : c)))}
                                    disabled={caja.items.length === 1}
                                    className="text-red-400 text-sm px-2 py-2 disabled:opacity-30"
                                    title="Quitar este sabor">✕</button>
                                </div>
                              );
                            })}
                            <button type="button"
                              onClick={() => setCajas((p) => p.map((c, k) => (k === ci
                                ? { ...c, items: [...c.items, { saborSlug: "", cantidad: 1, precioUnitario: "" }] } : c)))}
                              className="text-sm font-semibold hover:underline"
                              style={{ color: "var(--burdeos, #540027)" }}>
                              + Agregar sabor a esta caja
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <button type="button" onClick={() => setCajas((p) => [...p, cajaVacia()])}
                      className="text-sm font-semibold hover:underline"
                      style={{ color: "var(--burdeos, #540027)" }}>
                      + Agregar otra caja
                    </button>
                    <p className="text-xs text-gray-400">
                      Una caja de 6 o de 12 debe llevar justo esas piezas. Para una charola o
                      una cantidad distinta, elige <b>Galletas sueltas</b>.
                    </p>
                  </div>
                )}
              </fieldset>
            </section>

            {/* ── Aviso de inventario: informa, no bloquea ── */}
            {faltantes.length > 0 && (
              <div className="text-sm p-3 rounded border"
                   style={{ background: "#FFFBEB", borderColor: "#FCD34D", color: "#92400E" }}>
                <b>Te falta inventario para este pedido:</b>{" "}
                {faltantes.map((f) => `${f.faltan} de ${f.nombre}`).join(", ")}.
                Puedes agendarlo igual — es tu decisión si lo horneas.
              </div>
            )}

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
            {editando ? (
              <section className="bg-white shadow rounded-lg p-5">
                <h2 className="font-semibold mb-1">Lo que ya te pagó</h2>
                <p className="text-sm">
                  {abonado > 0 ? <b>{money(abonado)}</b> : <span className="text-gray-500">Nada todavía</span>}
                  <span className="text-gray-500"> · esto no cambia desde aquí.</span>
                </p>
                {saldo < 0 && (
                  <p className="text-sm mt-2 font-semibold" style={{ color: "#B45309" }}>
                    Con este cambio te pagó {money(Math.abs(saldo))} de más. Al guardar, el
                    comprobante se lo va a decir.
                  </p>
                )}
              </section>
            ) : (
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
            )}

            {/* ── Notas ── */}
            <section className="bg-white shadow rounded-lg p-5">
              <label className={labelCls}>Notas del pedido (alergias, para regalo, quién recoge…)</label>
              <textarea rows={3} maxLength={500} className={inputCls} value={notas}
                onChange={(e) => setNotas(e.target.value)} />
            </section>

            {/* ── Resumen pegado abajo ── */}
            <div className="sticky bottom-0 bg-white shadow-lg rounded-lg p-4 border">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                  <div>Galletas: <b>{money(subtotal)}</b>{envio > 0 && <> · Envío: <b>{money(envio)}</b></>}</div>
                  <div className="text-lg font-semibold">Total: {money(total)}</div>
                  {anticipo > 0 && (
                    <div className="text-xs text-gray-500">
                      {saldo < 0 ? (
                        <>Pagado {money(anticipo)} · <b style={{ color: "#B45309" }}>le devuelves {money(Math.abs(saldo))}</b></>
                      ) : (
                        <>Anticipo {money(anticipo)} · queda por cobrar <b>{money(saldo)}</b></>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {editando && (
                    <button type="button" onClick={() => router.push(`/dashboard/pedidos-galletas/${editarId}`)}
                      className="text-sm text-gray-500 hover:underline">
                      Cancelar
                    </button>
                  )}
                  <button type="submit" disabled={guardando || !total || cargandoPedido || hayAviso}
                    className="px-6 py-3 rounded-full text-sm font-semibold text-white disabled:opacity-40"
                    style={{ background: "var(--burdeos, #540027)" }}
                    title={hayAviso ? "Revisa el tamaño de las cajas" : undefined}>
                    {guardando
                      ? (editando ? "Guardando…" : "Agendando…")
                      : (editando ? "Guardar cambios" : "Agendar pedido")}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </main>
      </div>
      <FooterDashboard />
    </div>
  );
}

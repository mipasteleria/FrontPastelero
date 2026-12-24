import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import { poppins, sofia } from "@/src/lib/fonts";
import { STORE_ADDRESS, STORE_MAPS_URL, waLink } from "@/src/lib/negocio";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

const money = (n) => `$${(Number(n) || 0).toLocaleString("es-MX")} MXN`;
const fLarga = (d) =>
  d
    ? new Date(d).toLocaleDateString("es-MX", {
        timeZone: "UTC", weekday: "long", day: "2-digit", month: "long", year: "numeric",
      })
    : "—";

const ESTADO_TEXTO = {
  pendiente: "Recibido",
  confirmado: "Confirmado",
  en_preparacion: "En preparación",
  listo: "Listo para entregar",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/**
 * Comprobante público de un pedido. Es lo que se abre desde el enlace que
 * la pastelería manda por WhatsApp: confirma a la clienta que su encargo
 * quedó registrado, sin pedirle cuenta ni contraseña.
 */
export default function ComprobantePedido() {
  const router = useRouter();
  const { token, pago } = router.query;
  const [p, setP] = useState(null);
  const [estado, setEstado] = useState("cargando");
  // En cuál de las dos colecciones se encontró. Hace falta para saber a
  // qué ruta pedirle el cobro del saldo; la clienta nunca lo ve.
  const [ruta, setRuta] = useState("");
  const [cobrando, setCobrando] = useState(false);
  // Los datos bancarios NO vienen con el comprobante: se piden aparte y
  // solo si la clienta toca el botón. Así no quedan en lo que se imprime
  // ni en la respuesta que se carga sola al abrir el enlace.
  const [datos, setDatos] = useState(null);
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!token) return;
    // Un solo enlace para los dos tipos de pedido: se busca en postres y,
    // si ahí no está, en galletas. Los tokens son de 32 caracteres al azar,
    // así que no se pisan entre sí. Para la clienta es un enlace y ya.
    (async () => {
      for (const r_ of ["postrePedidos", "galletaPedidos"]) {
        try {
          const r = await fetch(`${API_BASE}/${r_}/public/${token}`);
          if (!r.ok) continue;
          const j = await r.json();
          setP(j.data);
          setRuta(r_);
          setEstado("listo");
          return;
        } catch { /* se intenta con el siguiente */ }
      }
      setEstado("error");
    })();
  }, [token]);

  /**
   * Al volver de Stripe, el saldo todavía puede verse pendiente: quien lo
   * abona es el webhook, que llega por su cuenta unos instantes después.
   * Se recarga el comprobante una vez a los 3 segundos para que la clienta
   * vea su pago reflejado sin tener que refrescar ella.
   *
   * Si el webhook tardara más, el aviso de arriba ya le dice que su pago
   * sí se registró — no se queda pensando que no pasó nada.
   */
  useEffect(() => {
    if (pago !== "listo" || !token || !ruta) return;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`${API_BASE}/${ruta}/public/${token}`);
        if (r.ok) setP((await r.json()).data);
      } catch { /* el aviso ya explica que puede tardar */ }
    }, 3000);
    return () => clearTimeout(t);
  }, [pago, token, ruta]);

  /**
   * Manda a la clienta a pagar su saldo en Stripe.
   *
   * El importe no se manda desde aquí: lo calcula el servidor a partir del
   * pedido. Esta página es pública, y un monto que viniera del navegador
   * se podría alterar antes de llegar al cobro.
   */
  /** Pide los datos bancarios y los despliega. */
  async function verDatos() {
    setCargandoDatos(true);
    try {
      const r = await fetch(`${API_BASE}/${ruta}/public/${token}/datos-transferencia`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || "No disponible");
      setDatos(j.data);
    } catch {
      alert("No pudimos mostrarte los datos. Escríbenos por WhatsApp y te los pasamos.");
    } finally {
      setCargandoDatos(false);
    }
  }

  /**
   * Copia la CLABE al portapapeles.
   *
   * Copia los 18 dígitos sin espacios: los espacios son solo para que se
   * lea en pantalla, y pegados en la app del banco la harían inválida.
   */
  async function copiarClabe() {
    try {
      await navigator.clipboard.writeText(String(datos.clabe).replace(/\s/g, ""));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      // Navegador sin permiso de portapapeles: la CLABE está a la vista
      // y se puede seleccionar a mano, así que no vale interrumpir.
    }
  }

  async function pagarEnLinea() {
    setCobrando(true);
    try {
      const r = await fetch(`${API_BASE}/${ruta}/public/${token}/pagar-saldo`, { method: "POST" });
      const j = await r.json();
      if (!r.ok || !j.url) throw new Error(j.message || "No se pudo abrir el pago");
      window.location.href = j.url;
    } catch (e) {
      alert(e.message || "No se pudo abrir el pago. Intenta de nuevo o escríbenos por WhatsApp.");
      setCobrando(false);
    }
  }

  if (estado === "cargando") {
    return <Centro><p className="text-gray-400">Cargando tu comprobante…</p></Centro>;
  }

  if (estado === "error") {
    return (
      <Centro>
        <h1 className={`text-2xl mb-2 ${sofia.className}`}>No encontramos este pedido</h1>
        <p className="text-sm text-gray-500">
          Revisa que el enlace esté completo, o escríbenos y con gusto lo revisamos.
        </p>
      </Centro>
    );
  }

  const cancelado = p.estado === "cancelado";
  // Los postres traen foto; las galletas no, porque una caja lleva varios
  // sabores. La columna se muestra solo si de verdad hay algo que enseñar.
  const hayFotos = (p.items || []).some((it) => it.imagenUrl);

  return (
    <>
      <Head>
        <title>{`Pedido ${p.numeroOrden} · Pastelería el Ruiseñor`}</title>
        {/* Un comprobante no tiene por qué aparecer en Google. */}
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <div className={`min-h-screen py-8 px-4 ${poppins.className}`} style={{ background: "#fff8f9" }}>
        <div className="max-w-lg mx-auto bg-white shadow-lg rounded-2xl overflow-hidden print:shadow-none">
          <div className="px-6 py-5 text-white" style={{ background: "var(--burdeos, #540027)" }}>
            <p className="text-xs opacity-80">Pastelería el Ruiseñor</p>
            <h1 className={`text-2xl ${sofia.className}`}>
              {cancelado ? "Pedido cancelado" : "¡Tu pedido quedó registrado!"}
            </h1>
            <p className="text-sm opacity-90 mt-1">
              {p.cliente?.nombre ? `Gracias, ${p.cliente.nombre} 🌸` : "Gracias por tu encargo 🌸"}
            </p>
          </div>

          <div className="px-6 py-5 space-y-5">
            {/* Vuelta de Stripe. El pago lo confirma el webhook, que llega
                un momento después, así que el saldo de abajo puede tardar
                unos segundos en actualizarse. Decirlo evita que la clienta
                crea que su pago se perdió y lo intente otra vez. */}
            {pago === "listo" && (
              <div
                className="rounded-xl px-4 py-3 text-sm print:hidden"
                style={{ background: "#6FC9A822", color: "#047857" }}
              >
                <b>¡Listo, recibimos tu pago!</b> Si abajo todavía ves saldo
                pendiente, dale unos segundos: se actualiza solo.
              </div>
            )}
            {pago === "cancelado" && (
              <div
                className="rounded-xl px-4 py-3 text-sm print:hidden"
                style={{ background: "#FFF4E5", color: "#B45309" }}
              >
                No se hizo ningún cargo. Puedes intentarlo de nuevo o pagar
                cuando recibas tu pedido.
              </div>
            )}

            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-gray-500">Número de orden</p>
                <p className="font-mono font-semibold">{p.numeroOrden}</p>
              </div>
              <span
                className="text-xs font-semibold px-3 py-1 rounded-full"
                style={{
                  background: cancelado ? "#FF6F7D22" : "#6FC9A822",
                  color: cancelado ? "#B91C1C" : "#047857",
                }}
              >
                {ESTADO_TEXTO[p.estado] || p.estado}
              </span>
            </div>

            <div>
              <p className="text-xs text-gray-500 mb-1">
                {p.tipoEntrega === "envio" ? "Te lo llevamos" : "Lo recoges"}
              </p>
              {/* first-letter, no capitalize: en español solo va mayúscula
                  la inicial — "jueves, 24 de diciembre", no "24 De Diciembre De". */}
              <p className="font-semibold first-letter:uppercase">{fLarga(p.fechaEntrega)}</p>
              <p className="text-sm text-gray-600">a las {p.horaEntrega}</p>
              {p.tipoEntrega === "envio" && p.direccionEnvio && (
                <p className="text-sm text-gray-600 mt-1">
                  {[p.direccionEnvio.calleNumero, p.direccionEnvio.colonia, p.direccionEnvio.municipio]
                    .filter(Boolean).join(", ")}
                </p>
              )}
              {/* Si viene a recoger, necesita saber A DÓNDE. Antes solo decía
                  la fecha, y la dirección quedaba en el chat de WhatsApp —
                  que para entonces ya se perdió entre mensajes.
                  La dirección va escrita además del enlace: el comprobante
                  se imprime y se guarda, y en papel un botón no sirve. */}
              {p.tipoEntrega !== "envio" && (
                <div className="mt-2">
                  <p className="text-sm text-gray-700">{STORE_ADDRESS}</p>
                  <a
                    href={STORE_MAPS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm underline print:hidden"
                    style={{ color: "var(--burdeos, #540027)" }}
                  >
                    Ver cómo llegar en Google Maps
                  </a>
                </div>
              )}
            </div>

            <div>
              <p className="text-xs text-gray-500 mb-2">Tu pedido</p>
              <table className="w-full text-sm">
                <tbody>
                  {(p.items || []).map((it, i) => (
                    <tr key={i} className="border-b last:border-0 align-middle">
                      {/* La columna de foto solo existe si algún renglón
                          tiene imagen. En galletas no hay (una caja lleva
                          varios sabores), y una columna de huecos grises
                          se vería como fotos que no cargaron. */}
                      {hayFotos && (
                        <td className="py-2 pr-2 w-14">
                          {it.imagenUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={it.imagenUrl}
                              alt={it.nombre}
                              className="w-12 h-12 rounded-lg object-cover bg-gray-100"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-gray-100" />
                          )}
                        </td>
                      )}
                      <td className="py-2">
                        {it.nombre}
                        {/* Con detalle (galletas) la cantidad ya va dentro
                            de él: "Caja de 12 × 12" sobra. */}
                        {!it.detalle && (
                          <span className="text-xs text-gray-400"> × {it.cantidad}</span>
                        )}
                        {it.detalle && (
                          <span className="block text-xs text-gray-500">{it.detalle}</span>
                        )}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        ${Number(it.subtotal || 0).toLocaleString("es-MX")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="text-sm space-y-1 pt-3 border-t">
              {p.costoEnvio > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Envío</span><span>${Number(p.costoEnvio).toLocaleString("es-MX")}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-base">
                <span>Total</span><span>{money(p.total)}</span>
              </div>
              {p.anticipo > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Anticipo recibido</span><span>− {money(p.anticipo)}</span>
                </div>
              )}
              {/* Un saldo negativo pasa cuando el pedido se corrigió a la
                  baja después de que la clienta ya había pagado. Decirlo
                  es mejor que esconderlo: ella ya sabe cuánto dio. */}
              <div
                className="flex justify-between font-semibold"
                // Verde solo cuando ya no hay nada pendiente. Una devolución
                // también está pendiente, aunque le toque a la pastelería.
                style={{ color: p.saldo === 0 ? "#059669" : "#B45309" }}
              >
                <span>
                  {p.saldo > 0
                    ? "Pendiente por pagar"
                    : p.saldo < 0
                    ? "Te devolvemos"
                    : "Pagado"}
                </span>
                <span>{p.saldo === 0 ? "✓" : money(Math.abs(p.saldo))}</span>
              </div>
            </div>

            {/* Formas de pagar lo que falta.
                Aparece solo si hay saldo. El encabezado dice primero que
                puede pagar al recibir, porque es lo que la mayoría hace y
                no queremos que el comprobante se lea como un cobro. Lo de
                abajo son opciones para quien prefiera adelantarlo.
                La transferencia va de primera por decisión de la dueña:
                la tarjeta le cuesta comisión de pasarela. */}
            {p.saldo > 0 && p.estado !== "cancelado" && (
              <div className="pt-3 border-t print:hidden">
                <p className="text-sm text-gray-600 mb-3">
                  Puedes pagar el resto cuando recibas tu pedido. Si prefieres
                  adelantarlo:
                </p>

                {/* Si la pastelería ya capturó sus datos, la clienta los ve
                    aquí mismo. Si no, cae al WhatsApp de siempre: más vale
                    mandarla a preguntar que enseñarle una pantalla vacía. */}
                {p.hayTransferencia ? (
                  datos ? (
                    <div
                      className="rounded-xl px-4 py-3 text-sm"
                      style={{ background: "#FFF5F7", border: "1px solid #F3D9E0" }}
                    >
                      <p className="text-xs text-gray-500 mb-2">Transferencia</p>
                      <p><b>{datos.banco}</b></p>
                      <p className="text-gray-700">A nombre de {datos.titular}</p>
                      {/* La CLABE en monospace y partida de 4 en 4: así se
                          puede dictar o verificar a ojo sin equivocarse. */}
                      <p className="font-mono tracking-wider mt-1 break-all">
                        {String(datos.clabe).replace(/(.{4})/g, "$1 ").trim()}
                      </p>
                      {datos.nota && <p className="text-gray-600 mt-2">{datos.nota}</p>}
                      <button
                        onClick={copiarClabe}
                        className="mt-3 w-full px-4 py-2 rounded-full text-sm font-semibold text-white print:hidden"
                        style={{ background: "var(--burdeos, #540027)" }}
                      >
                        {copiado ? "¡CLABE copiada!" : "Copiar CLABE"}
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={verDatos}
                      disabled={cargandoDatos}
                      className="block w-full px-5 py-3 rounded-full text-sm font-semibold text-white text-center disabled:opacity-60"
                      style={{ background: "var(--burdeos, #540027)" }}
                    >
                      {cargandoDatos ? "Un momento…" : "Ver datos para transferir"}
                    </button>
                  )
                ) : (
                  <a
                    href={waLink(
                      `Hola, quiero los datos para transferir el saldo de mi pedido ${p.numeroOrden}.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-full px-5 py-3 rounded-full text-sm font-semibold text-white text-center"
                    style={{ background: "var(--burdeos, #540027)" }}
                  >
                    Pedir datos de transferencia
                  </a>
                )}

                <button
                  onClick={pagarEnLinea}
                  disabled={cobrando}
                  className="w-full mt-2 py-2 text-sm underline disabled:opacity-50"
                  style={{ color: "var(--burdeos, #540027)" }}
                >
                  {cobrando ? "Abriendo el pago…" : "o paga con tarjeta en línea"}
                </button>
              </div>
            )}

            {p.notas && (
              <div className="pt-3 border-t">
                <p className="text-xs text-gray-500 mb-1">Notas</p>
                <p className="text-sm whitespace-pre-wrap">{p.notas}</p>
              </div>
            )}

            <button
              onClick={() => window.print()}
              className="w-full px-5 py-2.5 rounded-full text-sm font-semibold border print:hidden"
              style={{ color: "var(--burdeos, #540027)", borderColor: "var(--burdeos, #540027)" }}
            >
              Guardar o imprimir
            </button>

            <p className="text-xs text-gray-400 text-center">
              Cualquier cambio en tu pedido, escríbenos por WhatsApp citando tu número de orden.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function Centro({ children }) {
  return (
    <div
      className={`min-h-screen flex items-center justify-center px-4 text-center ${poppins.className}`}
      style={{ background: "#fff8f9" }}
    >
      <div>{children}</div>
    </div>
  );
}

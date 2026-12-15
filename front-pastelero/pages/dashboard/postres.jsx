import { useEffect, useState } from "react";
import NavbarAdmin from "@/src/components/navbar";
import Asideadmin from "@/src/components/asideadmin";
import FooterDashboard from "@/src/components/footeradmin";
import Swal from "sweetalert2";
import { useAuth } from "@/src/context";
import { poppins, sofia } from "@/src/lib/fonts";
import { subirImagen } from "@/src/lib/imageUpload";
import EmpaqueEditor, { normalizarEmpaque } from "@/src/components/dashboard/EmpaqueEditor";


const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
const MAX_DESTACADOS = 4;

/** Genera un slug normalizado (minúsculas, sin acentos, guiones). */
function generarSlug(texto) {
  return (texto || "")
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // quita marcas diacríticas (acentos, ñ→n etc.)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

const FORM_VACIO = {
  _id: null,
  slug: "",
  nombre: "",
  descripcion: "",
  precio: "",
  imagenUrl: "",
  imagenFileName: "",
  activo: true,
  destacado: false,
  orden: 0,
  // Renglones de receta. Un postre normal lleva uno; un surtido (caja
  // de galletas variadas) lleva varios.
  recetas: [{ recetaId: "", cantidad: "1" }],
  costoEmpaque: "",
  empaque: [],
  enPuntoDeVenta: true,
  categoria: "postre",
  unidad: "pieza",
  minimo: "1",
  paso: "1",
};

export default function DashboardPostres() {
  const { userToken } = useAuth();
  const [postres, setPostres] = useState([]);
  const [recetas, setRecetas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(FORM_VACIO);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  // Desglose del precio sugerido devuelto por el endpoint del back.
  const [breakdown, setBreakdown] = useState(null);
  const [calculando, setCalculando] = useState(false);

  const editando = form._id != null;
  const destacadosCount = postres.filter((p) => p.destacado && p.activo).length;

  /* ── Carga inicial ── */
  async function cargar() {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/postres?incluyeInactivos=true`);
      const j = await r.json();
      setPostres(j?.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  /**
   * Cargar las recetas disponibles para el dropdown de receta.
   *
   * `/recetas/recetas` es solo-admin: sin token responde 401. Por eso
   * el token va explícito y la llamada no sale hasta tenerlo, en vez de
   * confiar en que el interceptor de `context.jsx` ya esté instalado.
   * Cuando salía sin token, el 401 resultante parecía una sesión
   * vencida y terminaba sacando al admin de la pantalla.
   */
  async function cargarRecetas(token) {
    try {
      const r = await fetch(`${API_BASE}/recetas/recetas`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const j = await r.json();
      // La API puede devolver el array directo o envuelto en { data }.
      const list = Array.isArray(j) ? j : (j?.data || []);
      setRecetas(list);
    } catch (e) {
      console.error("Error cargando recetas:", e);
    }
  }

  // El catálogo de postres es público; las recetas no. Se separan para
  // que la lista se vea aunque el token todavía no esté listo.
  useEffect(() => { cargar(); }, []);
  useEffect(() => { if (userToken) cargarRecetas(userToken); }, [userToken]);

  /* ── Editar / Nuevo ── */
  const editar = (p) => {
    setForm({
      _id: p._id,
      slug: p.slug || "",
      nombre: p.nombre || "",
      descripcion: p.descripcion || "",
      precio: p.precio ?? "",
      imagenUrl: p.imagenUrl || "",
      imagenFileName: p.imagenFileName || "",
      activo: p.activo !== false,
      destacado: !!p.destacado,
      orden: p.orden ?? 0,
      // Los postres viejos traen una sola receta en `recetaId`; se
      // convierte al primer renglón para que el form sea uno solo.
      recetas: Array.isArray(p.recetas) && p.recetas.length > 0
        ? p.recetas.map((r) => ({
            recetaId: String(r.recetaId?._id || r.recetaId || ""),
            cantidad: r.cantidad != null ? String(r.cantidad) : "1",
          }))
        : [{
            recetaId: p.recetaId || "",
            cantidad: p.cantidadReceta != null ? String(p.cantidadReceta) : "1",
          }],
      costoEmpaque: p.costoEmpaque ?? "",
      empaque: Array.isArray(p.empaque) ? p.empaque : [],
      enPuntoDeVenta: p.enPuntoDeVenta !== false,
      categoria: p.categoria || "postre",
      unidad: p.unidad || "pieza",
      minimo: p.minimo != null ? String(p.minimo) : "1",
      paso: p.paso != null ? String(p.paso) : "1",
    });
    setBreakdown(null); // limpiar desglose anterior al cargar otro postre
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  };
  const nuevo = () => {
    setForm(FORM_VACIO);
    setBreakdown(null);
  };

  /* ── Renglones de receta ──────────────────────────────────────
     Un postre normal lleva uno. Un surtido lleva varios: 4 de una
     receta, 4 de otra, 4 de otra. */
  const setRenglon = (i, campo, valor) =>
    setForm((p) => ({
      ...p,
      recetas: p.recetas.map((r, j) => (j === i ? { ...r, [campo]: valor } : r)),
    }));

  const agregarRenglon = () =>
    setForm((p) => ({ ...p, recetas: [...p.recetas, { recetaId: "", cantidad: "1" }] }));

  // Siempre queda al menos un renglón: un form sin ninguna fila no
  // deja claro cómo volver a agregar una.
  const quitarRenglon = (i) =>
    setForm((p) => {
      const quedan = p.recetas.filter((_, j) => j !== i);
      return { ...p, recetas: quedan.length > 0 ? quedan : [{ recetaId: "", cantidad: "1" }] };
    });

  /** Solo los renglones con receta elegida, con la cantidad ya en número. */
  const recetasParaElServidor = () =>
    (form.recetas || [])
      .filter((r) => r.recetaId)
      .map((r) => ({ recetaId: r.recetaId, cantidad: parseFloat(r.cantidad) || 0 }));

  /* Llamar al endpoint que calcula el precio sugerido desde la receta
     + branding global + empaque ingresado en este form. */
  const calcularPrecioSugerido = async () => {
    const renglones = recetasParaElServidor();
    if (renglones.length === 0) {
      return Swal.fire({ icon: "info", title: "Selecciona al menos una receta", background: "#fff1f2", color: "#540027" });
    }
    setCalculando(true);
    try {
      const r = await fetch(`${API_BASE}/postres/calcular-precio`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          recetas: renglones,
          costoEmpaque: parseFloat(form.costoEmpaque || 0),
          empaque: normalizarEmpaque(form.empaque),
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.message || `HTTP ${r.status}`);
      setBreakdown(j.data);
    } catch (err) {
      console.error(err);
      Swal.fire({ icon: "error", title: "No se pudo calcular", text: String(err.message || err), background: "#fff1f2", color: "#540027" });
    } finally {
      setCalculando(false);
    }
  };

  /* Copiar el precio sugerido al campo `precio` del form. */
  const usarPrecioSugerido = () => {
    if (!breakdown?.precioSugerido) return;
    setForm((p) => ({ ...p, precio: String(breakdown.precioSugerido) }));
  };

  /* ── Auto-slug al cambiar nombre (solo si estamos creando) ── */
  const onNombreChange = (e) => {
    const nombre = e.target.value;
    setForm((p) => ({
      ...p,
      nombre,
      slug: editando ? p.slug : generarSlug(nombre),
    }));
  };

  /* ── Submit (create / update) ── */
  const guardar = async (e) => {
    e.preventDefault();
    if (!form.nombre.trim()) {
      return Swal.fire({ icon: "warning", title: "El nombre es obligatorio", background: "#fff1f2", color: "#540027" });
    }
    if (!form.slug.trim()) {
      return Swal.fire({ icon: "warning", title: "El slug es obligatorio", background: "#fff1f2", color: "#540027" });
    }
    const precioNum = Number(form.precio);
    if (!Number.isFinite(precioNum) || precioNum < 0) {
      return Swal.fire({ icon: "warning", title: "El precio debe ser un número ≥ 0", background: "#fff1f2", color: "#540027" });
    }

    setSubmitting(true);
    try {
      const url = editando ? `${API_BASE}/postres/${form._id}` : `${API_BASE}/postres`;
      const method = editando ? "PUT" : "POST";
      const payload = {
        slug: form.slug.trim(),
        nombre: form.nombre.trim(),
        descripcion: form.descripcion.trim(),
        precio: precioNum,
        imagenUrl: form.imagenUrl,
        imagenFileName: form.imagenFileName,
        activo: form.activo,
        enPuntoDeVenta: form.enPuntoDeVenta !== false,
        destacado: form.destacado,
        orden: Number(form.orden) || 0,
        recetas: recetasParaElServidor(),
        // `recetaId`/`cantidadReceta` se siguen mandando con el primer
        // renglón: hay pantallas y reportes que todavía leen el par
        // viejo, y así no ven un postre "sin receta".
        recetaId: recetasParaElServidor()[0]?.recetaId || null,
        cantidadReceta: recetasParaElServidor()[0]?.cantidad ?? 1,
        costoEmpaque: parseFloat(form.costoEmpaque || 0),
        empaque: normalizarEmpaque(form.empaque),
        categoria: form.categoria,
        unidad: form.unidad,
        minimo: parseFloat(form.minimo || 1),
        paso: parseFloat(form.paso || 1),
      };
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.message || `HTTP ${r.status}`);
      await cargar();
      setForm(FORM_VACIO);
      setBreakdown(null);
      Swal.fire({ icon: "success", title: editando ? "Postre actualizado" : "Postre creado", timer: 1500, showConfirmButton: false, background: "#fff1f2", color: "#540027" });
    } catch (err) {
      console.error(err);
      Swal.fire({ icon: "error", title: "No se pudo guardar", text: String(err.message || err), background: "#fff1f2", color: "#540027" });
    } finally {
      setSubmitting(false);
    }
  };

  /* ── Borrar ── */
  const borrar = async (p) => {
    const c = await Swal.fire({
      icon: "warning",
      title: `¿Borrar "${p.nombre}"?`,
      text: "Acción irreversible. También se borrará su imagen del bucket.",
      showCancelButton: true,
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      background: "#fff1f2",
      color: "#540027",
    });
    if (!c.isConfirmed) return;
    try {
      const r = await fetch(`${API_BASE}/postres/${p._id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${userToken}` },
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await cargar();
      if (form._id === p._id) setForm(FORM_VACIO);
    } catch (err) {
      console.error(err);
      Swal.fire({ icon: "error", title: "No se pudo borrar", background: "#fff1f2", color: "#540027" });
    }
  };

  /* ── Toggle destacado inline (sin abrir form) ── */
  const toggleDestacado = async (p) => {
    const proximo = !p.destacado;
    if (proximo && destacadosCount >= MAX_DESTACADOS) {
      return Swal.fire({
        icon: "info",
        title: `Ya hay ${MAX_DESTACADOS} destacados`,
        text: "Quita uno antes de marcar este.",
        background: "#fff1f2", color: "#540027",
      });
    }
    try {
      const r = await fetch(`${API_BASE}/postres/${p._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({ destacado: proximo }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.message || `HTTP ${r.status}`);
      await cargar();
    } catch (err) {
      console.error(err);
      Swal.fire({ icon: "error", title: "No se pudo actualizar", text: String(err.message || err), background: "#fff1f2", color: "#540027" });
    }
  };

  /* ── Subir imagen del postre actual (form) ── */
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { fileUrl, fileName } = await subirImagen(file, API_BASE, userToken);
      setForm((p) => ({ ...p, imagenUrl: fileUrl, imagenFileName: fileName }));
      Swal.fire({ icon: "success", title: "Imagen subida", text: "No olvides guardar el postre.", timer: 1800, showConfirmButton: false, background: "#fff1f2", color: "#540027" });
    } catch (err) {
      console.error(err);
      Swal.fire({ icon: "error", title: "No se pudo subir", text: String(err.message || err), background: "#fff1f2", color: "#540027" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const inputStyle = "bg-gray-50 border border-secondary text-sm rounded-lg focus:ring-accent focus:border-accent block w-full p-2.5";

  return (
    <div className={`text-text ${poppins.className}`}>
      <NavbarAdmin className="fixed top-0 w-full z-50" />
      <div className="flex flex-row mt-16">
        <Asideadmin />
        <main className="flex-grow md:w-3/4 mb-14 max-w-screen-lg mx-auto">
          <div className="flex items-center justify-between px-6 pt-6">
            <h1 className={`text-4xl ${sofia.className}`}>Postres</h1>
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>
              Destacados: <strong>{destacadosCount}/{MAX_DESTACADOS}</strong>
            </span>
          </div>

          {/* ── Lista ─────────────────────────────────────────── */}
          <section className="px-6 mt-4">
            {loading ? (
              <p>Cargando…</p>
            ) : postres.length === 0 ? (
              <div className="border border-dashed border-secondary rounded-2xl p-8 text-center text-gray-600">
                Aún no hay postres. Crea el primero usando el formulario de abajo.
              </div>
            ) : (
              <div className="overflow-x-auto border border-secondary rounded-2xl bg-white">
                <table className="w-full text-sm">
                  <thead style={{ background: "#fff1f2", color: "#540027" }}>
                    <tr>
                      <th className="text-left p-3">Imagen</th>
                      <th className="text-left p-3">Nombre</th>
                      <th className="text-left p-3">Precio</th>
                      <th className="text-left p-3">Venta</th>
                      <th className="text-center p-3">Activo</th>
                      <th className="text-center p-3">Destacado</th>
                      <th className="text-center p-3">Orden</th>
                      <th className="text-right p-3">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {postres.map((p) => (
                      <tr key={p._id} className="border-t border-secondary">
                        <td className="p-3">
                          <div
                            style={{
                              width: 56, height: 56, borderRadius: 12,
                              background: "#fafafa", border: "1px solid #eee",
                              backgroundImage: p.imagenUrl ? `url(${p.imagenUrl})` : "none",
                              backgroundSize: "contain", backgroundRepeat: "no-repeat", backgroundPosition: "center",
                            }}
                          />
                        </td>
                        <td className="p-3">
                          <div className="font-semibold">{p.nombre}</div>
                          <div className="text-xs text-gray-500">{p.slug}</div>
                        </td>
                        <td className="p-3 font-bold">${Number(p.precio).toFixed(2)}</td>
                        <td className="p-3 text-xs" style={{ color: "var(--text-soft)" }}>
                          <span style={{ fontWeight: 700, color: p.categoria === "galleta" ? "#6B4F1A" : "var(--burdeos)" }}>
                            {p.categoria === "galleta" ? "🍪 Galleta" : "🍮 Postre"}
                          </span>
                          <br />
                          por {p.unidad === "kg" ? "kilo" : (p.unidad || "pieza")}
                          {Number(p.minimo) > 1 ? ` · mín ${p.minimo}` : ""}
                        </td>
                        <td className="p-3 text-center">{p.activo ? "✓" : "—"}</td>
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => toggleDestacado(p)}
                            title={p.destacado ? "Quitar de destacados" : "Marcar como destacado"}
                            className="text-lg"
                            style={{ color: p.destacado ? "#FF6F7D" : "#bbb" }}
                          >
                            {p.destacado ? "★" : "☆"}
                          </button>
                        </td>
                        <td className="p-3 text-center text-gray-600">{p.orden}</td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => editar(p)}
                            className="px-3 py-1 rounded-full border border-secondary mr-2 hover:bg-rosa-4"
                            style={{ color: "var(--burdeos)" }}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => borrar(p)}
                            className="px-3 py-1 rounded-full text-white hover:opacity-90"
                            style={{ background: "#dc2626" }}
                          >
                            Borrar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* ── Form crear / editar ─────────────────────────── */}
          <section className="px-6 mt-8">
            <div className="flex items-center justify-between mb-3">
              <h2 className={`text-2xl ${sofia.className}`}>
                {editando ? `Editar "${form.nombre}"` : "Nuevo postre"}
              </h2>
              {editando && (
                <button
                  type="button"
                  onClick={nuevo}
                  className="px-4 py-2 rounded-full border border-secondary hover:bg-rosa-4"
                  style={{ color: "var(--burdeos)" }}
                >
                  + Nuevo (limpiar form)
                </button>
              )}
            </div>

            <form onSubmit={guardar} className="border border-secondary rounded-2xl p-6 bg-white space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <label className="block mb-1 text-sm font-medium">Nombre *</label>
                  <input type="text" value={form.nombre} onChange={onNombreChange} className={inputStyle} placeholder="Pay de pistache" />
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium">Slug (URL) *</label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                    className={inputStyle}
                    placeholder="pay-de-pistache"
                    pattern="[a-z0-9-]+"
                  />
                  <p className="text-xs text-gray-500 mt-1">Minúsculas, números y guiones. Aparece en la URL pública.</p>
                </div>
              </div>

              <div>
                <label className="block mb-1 text-sm font-medium">Descripción</label>
                <textarea
                  value={form.descripcion}
                  onChange={(e) => setForm((p) => ({ ...p, descripcion: e.target.value }))}
                  className={inputStyle}
                  rows={3}
                  placeholder="Masa de mantequilla rellena de crema de pistache…"
                />
              </div>

              {/* ── Cálculo de precio sugerido desde receta ─────────── */}
              <div className="p-4 rounded-xl border border-secondary" style={{ background: "#fff1f2" }}>
                <h3 className={`text-xl mb-2 ${sofia.className}`} style={{ color: "var(--burdeos)" }}>
                  Calcular precio sugerido
                </h3>
                <p className="text-xs text-gray-600 mb-3">
                  Indica de qué receta(s) sale <strong>1 postre</strong> y cuánto usa de cada una.
                  Para un surtido, agrega un renglón por receta. El branding global se suma
                  automáticamente desde Gastos fijos.
                </p>

                {/* Un renglón por receta. Los surtidos (caja de galletas
                    variadas) llevan varios; lo normal es uno solo. */}
                {form.recetas.map((fila, i) => {
                  const r = recetas.find((x) => String(x._id) === String(fila.recetaId));
                  const unidad = r?.unidadRendimiento || "porcion";
                  return (
                    <div key={i} className="grid md:grid-cols-6 gap-3 items-end mb-2">
                      <div className="md:col-span-4">
                        {i === 0 && <label className="block mb-1 text-sm font-medium">Receta</label>}
                        <select
                          value={fila.recetaId}
                          onChange={(e) => setRenglon(i, "recetaId", e.target.value)}
                          className={inputStyle}
                        >
                          <option value="">— Sin receta —</option>
                          {recetas.map((rec) => (
                            <option key={rec._id} value={rec._id}>
                              {rec.nombre_receta} ({rec.portions} {rec.unidadRendimiento || "porcion"}, ${Number(rec.total_cost).toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        {i === 0 && (
                          <label className="block mb-1 text-sm font-medium">Cuánto usa</label>
                        )}
                        <input
                          type="number" step="0.01" min="0"
                          value={fila.cantidad}
                          onChange={(e) => setRenglon(i, "cantidad", e.target.value)}
                          className={inputStyle}
                          placeholder="1"
                        />
                        {r && <span className="text-xs text-gray-500">{unidad}</span>}
                      </div>
                      <div>
                        {i === 0 && <label className="block mb-1 text-sm font-medium">&nbsp;</label>}
                        <button
                          type="button"
                          onClick={() => quitarRenglon(i)}
                          className="px-3 py-2 rounded-lg border border-secondary text-sm w-full"
                          style={{ color: "var(--burdeos)" }}
                          aria-label={`Quitar la receta del renglón ${i + 1}`}
                        >
                          Quitar
                        </button>
                      </div>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={agregarRenglon}
                  className="text-sm font-semibold mt-1"
                  style={{ color: "var(--burdeos)" }}
                >
                  + Agregar receta
                </button>

                {/* Empaque: renglones ligados a materia prima. El campo
                    numérico viejo (`costoEmpaque`) se sigue usando como
                    fallback cuando no hay renglones capturados. */}
                <div className="mt-3">
                  <EmpaqueEditor
                    value={form.empaque}
                    onChange={(empaque) => setForm((p) => ({ ...p, empaque }))}
                    apiBase={API_BASE}
                    authHeader={userToken ? { Authorization: `Bearer ${userToken}` } : {}}
                  />
                  {(!form.empaque || form.empaque.length === 0) && (
                    <div className="mt-2">
                      <label className="block mb-1 text-sm font-medium">
                        …o un costo de empaque único (MXN)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={form.costoEmpaque}
                        onChange={(e) => setForm((p) => ({ ...p, costoEmpaque: e.target.value }))}
                        className={inputStyle}
                        placeholder="ej. 15 (domo, caja, etc.)"
                      />
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <button
                    type="button"
                    onClick={calcularPrecioSugerido}
                    disabled={recetasParaElServidor().length === 0 || calculando}
                    className="px-4 py-2.5 rounded-full text-white font-bold disabled:opacity-50"
                    style={{ background: "var(--burdeos)" }}
                  >
                    {calculando ? "Calculando…" : "Calcular precio sugerido"}
                  </button>
                </div>

                {breakdown && (
                  <div className="mt-4 bg-white rounded-lg p-4 border border-secondary">
                    <table className="w-full text-sm">
                      <tbody>
                        {/* Un renglón por receta. Con un surtido, esta
                            lista es lo único que explica de dónde sale
                            el costo de materia prima. */}
                        {(breakdown.recetas || []).map((r) => (
                          <tr key={String(r.recetaId)}>
                            <td className="py-1">
                              <strong>{r.nombre}</strong>
                              <span className="text-gray-500">
                                {" "}· {r.cantidad} {r.unidad} × ${r.costoUnitario.toFixed(2)}
                              </span>
                            </td>
                            <td className="py-1 text-right">${r.subtotal.toFixed(2)}</td>
                          </tr>
                        ))}
                        {(breakdown.recetas || []).length > 1 && (
                          <tr>
                            <td className="py-1 font-semibold">Materia prima</td>
                            <td className="py-1 text-right font-semibold">${breakdown.costoMateriaPrima.toFixed(2)}</td>
                          </tr>
                        )}
                        <tr><td className="py-1">+ Branding (global)</td><td className="py-1 text-right">${breakdown.costoBranding.toFixed(2)}</td></tr>
                        <tr><td className="py-1">+ Empaque ({breakdown.empaqueFuente === "renglones" ? "desglosado" : "monto único"})</td><td className="py-1 text-right">${breakdown.costoEmpaque.toFixed(2)}</td></tr>
                        {(breakdown.empaqueDetalle || []).map((d, i) => (
                          <tr key={i} className="text-gray-500">
                            <td className="py-0.5 pl-8 text-xs">
                              {d.concepto} {d.cantidad !== 1 && `×${d.cantidad}`}
                              {d.fuente === "insumo" && " (materia prima)"}
                              {d.fuente === "insumo-faltante" && " ⚠️ insumo borrado"}
                            </td>
                            <td className="py-0.5 text-right text-xs">${d.subtotal.toFixed(2)}</td>
                          </tr>
                        ))}
                        <tr className="border-t border-secondary"><td className="py-2 font-bold">Costo total</td><td className="py-2 text-right font-bold">${breakdown.costoTotal.toFixed(2)}</td></tr>
                        <tr><td className="py-1 text-gray-600">+ Markup ({breakdown.markupPct}%)</td><td className="py-1 text-right text-gray-600">${((breakdown.precioAntesDeComision ?? breakdown.precioSugerido) - breakdown.costoTotal).toFixed(2)}</td></tr>
                        {/* Se descuenta de la ganancia, no se suma al
                            precio, y solo si el cliente paga con tarjeta. */}
                        {breakdown.comisionDescontada > 0 && (
                          <tr>
                            <td className="py-1 text-gray-600">
                              − Comisión {breakdown.comisionProveedor || "pasarela"} ({breakdown.comisionPctUnitaria}%)
                            </td>
                            <td className="py-1 text-right text-gray-600">${breakdown.comisionDescontada.toFixed(2)}</td>
                          </tr>
                        )}
                        <tr className="border-t border-secondary"><td className="py-2 font-bold" style={{ color: "var(--burdeos)" }}>Precio sugerido</td><td className="py-2 text-right font-bold text-xl" style={{ color: "var(--burdeos)" }}>${breakdown.precioSugerido.toFixed(2)}</td></tr>
                      </tbody>
                    </table>

                    {/* Lo que el cálculo no pudo decidir solo: márgenes
                        distintos entre recetas, o un renglón que no
                        sumó. Se dice en vez de elegir a escondidas. */}
                    {(breakdown.advertencias || []).length > 0 && (
                      <ul className="mt-3 text-xs rounded-lg p-3 space-y-1" style={{ background: "#FFF8E6", color: "#7A5A00" }}>
                        {breakdown.advertencias.map((a, i) => <li key={i}>⚠️ {a}</li>)}
                      </ul>
                    )}

                    <button
                      type="button"
                      onClick={usarPrecioSugerido}
                      className="mt-3 px-4 py-2 rounded-full text-sm font-bold border border-secondary hover:bg-rosa-4"
                      style={{ color: "var(--burdeos)" }}
                    >
                      Usar como precio del postre →
                    </button>
                  </div>
                )}
              </div>

              {/* Categoría y forma de venta */}
              <div className="grid md:grid-cols-4 gap-4 mb-4 p-3 rounded-lg" style={{ background: "var(--rosa-4, #FFF3F5)" }}>
                <div>
                  <label className="block mb-1 text-sm font-medium">Catálogo</label>
                  <select
                    value={form.categoria}
                    onChange={(e) => setForm((p) => ({ ...p, categoria: e.target.value }))}
                    className={inputStyle}
                  >
                    <option value="postre">Postres</option>
                    <option value="galleta">Galletas artesanales</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">Define en qué página aparece.</p>
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium">Se vende por</label>
                  <select
                    value={form.unidad}
                    onChange={(e) => {
                      const unidad = e.target.value;
                      // Al pasar a peso, sugiere medio kilo como mínimo/paso.
                      setForm((p) => ({
                        ...p,
                        unidad,
                        minimo: unidad === "kg" ? "0.5" : p.minimo,
                        paso: unidad === "kg" ? "0.5" : p.paso,
                      }));
                    }}
                    className={inputStyle}
                  >
                    <option value="pieza">Pieza</option>
                    <option value="docena">Docena</option>
                    <option value="kg">Kilo (peso)</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">El precio es por esta unidad.</p>
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium">Mínimo</label>
                  <input
                    type="number"
                    step={form.unidad === "kg" ? "0.1" : "1"}
                    min="0"
                    value={form.minimo}
                    onChange={(e) => setForm((p) => ({ ...p, minimo: e.target.value }))}
                    className={inputStyle}
                  />
                  <p className="text-xs text-gray-500 mt-1">Ej. 6 piezas, 0.5 kg.</p>
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium">Incremento</label>
                  <input
                    type="number"
                    step={form.unidad === "kg" ? "0.1" : "1"}
                    min="0"
                    value={form.paso}
                    onChange={(e) => setForm((p) => ({ ...p, paso: e.target.value }))}
                    className={inputStyle}
                  />
                  <p className="text-xs text-gray-500 mt-1">De cuánto en cuánto puede subir.</p>
                </div>
              </div>

              <div className="grid md:grid-cols-3 gap-4">
                <div>
                  <label className="block mb-1 text-sm font-medium">
                    Precio (MXN) por {form.unidad === "kg" ? "kilo" : form.unidad} *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.precio}
                    onChange={(e) => setForm((p) => ({ ...p, precio: e.target.value }))}
                    className={inputStyle}
                  />
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium">Orden</label>
                  <input
                    type="number"
                    value={form.orden}
                    onChange={(e) => setForm((p) => ({ ...p, orden: e.target.value }))}
                    className={inputStyle}
                  />
                  <p className="text-xs text-gray-500 mt-1">Menor = aparece antes.</p>
                </div>
                <div className="flex flex-col gap-2 pt-6">
                  <label className="inline-flex items-center gap-2">
                    {/* Permite venderlo en línea sin ofrecerlo en mostrador. */}
                    <input type="checkbox" checked={form.enPuntoDeVenta !== false} onChange={(e) => setForm((p) => ({ ...p, enPuntoDeVenta: e.target.checked }))} />
                    <span className="text-sm">En punto de venta</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={form.activo} onChange={(e) => setForm((p) => ({ ...p, activo: e.target.checked }))} />
                    <span className="text-sm">Activo (visible en el catálogo)</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.destacado}
                      onChange={(e) => {
                        const proximo = e.target.checked;
                        if (proximo && !form.destacado && destacadosCount >= MAX_DESTACADOS) {
                          Swal.fire({ icon: "info", title: `Ya hay ${MAX_DESTACADOS} destacados`, background: "#fff1f2", color: "#540027" });
                          return;
                        }
                        setForm((p) => ({ ...p, destacado: proximo }));
                      }}
                    />
                    <span className="text-sm">Destacado (aparece en el home)</span>
                  </label>
                </div>
              </div>

              {/* ── Imagen ──────────────────────────────────── */}
              <div>
                <label className="block mb-1 text-sm font-medium">Imagen</label>
                <div className="flex items-center gap-4 flex-wrap">
                  <div
                    style={{
                      width: 120, height: 120, borderRadius: 16,
                      background: "#fafafa", border: "1px dashed #ddd",
                      backgroundImage: form.imagenUrl ? `url(${form.imagenUrl})` : "none",
                      backgroundSize: "contain", backgroundRepeat: "no-repeat", backgroundPosition: "center",
                    }}
                  />
                  <div>
                    <label className="inline-block px-4 py-2 rounded-full text-white font-bold cursor-pointer hover:opacity-90" style={{ background: "var(--burdeos)" }}>
                      <input type="file" accept="image/png,image/webp,image/jpeg" onChange={handleFileChange} disabled={uploading} style={{ display: "none" }} />
                      {uploading ? "Subiendo…" : (form.imagenUrl ? "Reemplazar imagen" : "Subir imagen")}
                    </label>
                    {form.imagenUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, imagenUrl: "", imagenFileName: "" }))}
                        className="ml-3 px-4 py-2 rounded-full border border-secondary hover:bg-rosa-4"
                        style={{ color: "var(--burdeos)" }}
                        disabled={uploading}
                      >
                        Quitar imagen
                      </button>
                    )}
                    <p className="text-xs text-gray-500 mt-2">PNG (transparente recomendado), WEBP o JPG. Se redimensiona a 1200 px de lado mayor.</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting || uploading}
                  className="px-6 py-3 rounded-full text-white font-bold disabled:opacity-50"
                  style={{ background: "var(--burdeos)" }}
                >
                  {submitting ? "Guardando…" : (editando ? "Guardar cambios" : "Crear postre")}
                </button>
                {editando && (
                  <button
                    type="button"
                    onClick={nuevo}
                    disabled={submitting || uploading}
                    className="px-6 py-3 rounded-full border border-secondary"
                    style={{ color: "var(--burdeos)" }}
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </section>
        </main>
      </div>
      <FooterDashboard />
    </div>
  );
}

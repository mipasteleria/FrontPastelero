import Link from "next/link";
import { useForm } from "react-hook-form";
import NavbarAdmin from "@/src/components/navbar";
import { poppins, sofia } from "@/src/lib/fonts";
import Asideadmin from "@/src/components/asideadmin";
import FooterDashboard from "@/src/components/footeradmin";
import { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Swal from "sweetalert2";
import { useAuth } from "@/src/context";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

/**
 * El insumo se carga en el navegador, no en `getServerSideProps`.
 *
 * `/insumos/:id` exige admin desde que se cerraron los endpoints de
 * costos, y el servidor de Next no tiene el token del usuario: desde
 * allá la llamada siempre devolvía 401 y la pantalla abría vacía.
 *
 * El formulario se monta hasta que el insumo llegó, porque `useForm`
 * congela sus `defaultValues` en el primer render.
 */
export default function EditarInsumoPage() {
  const router = useRouter();
  const { id } = router.query;
  const [insumo, setInsumo] = useState(null);
  const [error, setError] = useState("");
  const { userToken } = useAuth();

  useEffect(() => {
    if (!id || !userToken) return;
    let vivo = true;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/insumos/${id}`, {
          headers: { Authorization: `Bearer ${userToken}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (vivo) setInsumo(data?.data || data);
      } catch (e) {
        if (vivo) setError("No se pudo cargar el insumo.");
      }
    })();
    return () => { vivo = false; };
  }, [id, userToken]);

  if (error) return <p className="p-8 text-center text-text">{error}</p>;
  if (!insumo) return <p className="p-8 text-center text-text">Cargando insumo…</p>;

  return <EditarInsumo insumo={insumo} />;
}

function EditarInsumo({ insumo }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
  } = useForm({
    defaultValues: {
      name: insumo.name,
      amount: insumo.amount,
      cost: insumo.cost,
      unit: insumo.unit,
    },
  });

  const router = useRouter(); // Usa useRouter
  const { userToken } = useAuth();

  const quantity = watch("amount");
  const cost = watch("cost");
  const [costPerUnit, setCostPerUnit] = useState(insumo.cost / insumo.amount);

  useEffect(() => {
    calculateCostPerUnit(quantity, cost);
  }, [quantity, cost]);

  const calculateCostPerUnit = (quantity, cost) => {
    if (quantity && cost) {
      setCostPerUnit((parseFloat(cost) / parseFloat(quantity)).toFixed(2));
    } else {
      setCostPerUnit(0);
    }
  };

  const handleQuantityChange = (e) => {
    const value = e.target.value;
    setValue("amount", value);
    calculateCostPerUnit(value, cost);
  };

  const handleCostChange = (e) => {
    const value = e.target.value;
    setValue("cost", value);
    calculateCostPerUnit(quantity, value);
  };

  const onSubmit = async (data) => {
    try {
      const response = await fetch(`${API_BASE}/insumos/${insumo._id}`, {
        method: "PUT",
        body: JSON.stringify(data),
        headers: {
          "Content-type": "application/json; charset=UTF-8",
          Authorization: `Bearer ${userToken}`,
        },
      });

      if (response.ok) {
        Swal.fire({
          title: "¡Insumo Actualizado!",
          text: "Insumo o trabajo manual editado correctamente.",
          icon: "success",
          timer: 2000,
          timerProgressBar: true,
          showConfirmButton: false,
          background: "#fff1f2",
          color: "#540027",
        });
        return;
      }

      // 409: el nuevo nombre choca con otro insumo existente
      if (response.status === 409) {
        const json = await response.json().catch(() => ({}));
        const existente = json.existente;
        const result = await Swal.fire({
          title: "Nombre duplicado",
          html: existente
            ? `Ya existe otro insumo con el mismo nombre: <b>"${existente.name}"</b>.<br>Cambia el nombre o ve a editar ese otro.`
            : json.message || "Ese nombre ya está en uso por otro insumo.",
          icon: "warning",
          showCancelButton: !!existente,
          confirmButtonText: existente ? "Ir al otro insumo" : "Entendido",
          cancelButtonText: "Cancelar",
          background: "#fff1f2",
          color: "#540027",
        });
        if (result.isConfirmed && existente) {
          router.push(`/dashboard/insumosytrabajomanual/editarinsumosotrabajo/${existente._id}`);
        }
        return;
      }

      const errorData = await response.json().catch(() => ({}));
      Swal.fire({
        title: "Error",
        text: errorData.message || "No se pudo editar el insumo o trabajo.",
        icon: "error",
        timer: 2000,
        timerProgressBar: true,
        showConfirmButton: false,
        background: "#fff1f2",
        color: "#540027",
      });
    } catch (error) {
      console.error("Error:", error);
      Swal.fire({
        title: "Error",
        text: "Error al conectar con el servidor.",
        icon: "error",
        timer: 2000,
        timerProgressBar: true,
        showConfirmButton: false,
        background: "#fff1f2",
        color: "#540027",
      });
    }
  };

  return (
    <div className={`text-text ${poppins.className}`}>
      <NavbarAdmin className="fixed top-0 w-full z-50" />
      <div className="flex flex-row mt-16">
        <Asideadmin />
        <main className={`text-text ${poppins.className} flex-grow w-3/4`}>
          <h1 className={`text-4xl p-4 ${sofia.className}`}>
            Editar insumos o trabajo manual
          </h1>
          <form
            className="m-4 flex flex-col w-3/4 mx-auto"
            onSubmit={handleSubmit(onSubmit)}
          >
            <div>
              <div className="mb-6">
                <label
                  htmlFor="recipe_name"
                  className="block mb-2 text-sm font-medium dark:text-white"
                >
                  Nombre
                </label>
                <input
                  type="text"
                  id="recipe_name"
                  {...register("name", { required: "Nombre es requerido" })}
                  className="bg-gray-50 border border-secondary text-sm rounded-lg focus:ring-accent focus:border-accent block w-full p-2.5 dark:placeholder-secondary dark:focus:ring-blue-500 dark:focus:border-accent"
                  placeholder="Pastel de vainilla"
                />
                {errors.name && (
                  <p className="text-red-600">{errors.name.message}</p>
                )}
              </div>
              <div className="grid gap-6 mb-6">
                <div>
                  <label
                    htmlFor="quantity"
                    className="block mb-2 text-sm font-medium dark:text-white"
                  >
                    Cantidad
                  </label>
                  <input
                    type="number"
                    id="quantity"
                    {...register("amount", {
                      required: "Cantidad es requerida",
                    })}
                    className="bg-gray-50 border border-secondary text-sm rounded-lg focus:ring-accent focus:border-accent block w-full p-2.5 dark:placeholder-secondary dark:focus:ring-blue-500 dark:focus:border-accent"
                    placeholder="0.0"
                    onChange={handleQuantityChange}
                  />
                  {errors.amount && (
                    <p className="text-red-600">{errors.amount.message}</p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="cost"
                    className="block mb-2 text-sm font-medium dark:text-white"
                  >
                    Costo
                  </label>
                  <input
                    type="number"
                    id="cost"
                    {...register("cost", { required: "Costo es requerido" })}
                    className="bg-gray-50 border border-secondary text-sm rounded-lg focus:ring-accent focus:border-accent block w-full p-2.5 dark:placeholder-secondary dark:focus:ring-blue-500 dark:focus:border-accent"
                    placeholder="0.0"
                    onChange={handleCostChange}
                  />
                  {errors.cost && (
                    <p className="text-red-600">{errors.cost.message}</p>
                  )}
                </div>
                <div className="flex items-end">
                  <div className="w-full">
                    <label
                      htmlFor="unit"
                      className="block mb-2 text-sm font-medium dark:text-white"
                    >
                      Unidad
                    </label>
                    <select
                      id="unit"
                      {...register("unit", { required: "Unidad es requerida" })}
                      className="bg-gray-50 border border-secondary text-sm rounded-lg focus:ring-accent focus:border-accent block w-full p-2.5 dark:placeholder-secondary dark:focus:ring-blue-500 dark:focus:border-accent"
                    >
                      <option value="gr">gramos</option>
                      <option value="ml">mililitros</option>
                      <option value="pza">piezas</option>
                    </select>
                    {errors.unit && (
                      <p className="text-red-600">{errors.unit.message}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="m-4 w-3/4 mx-auto text-lg">
              Costo unitario: {costPerUnit}
            </div>
            <div className="flex flex-col md:flex-row justify-center mb-10">
            <button
              type="submit"
              className="shadow-md text-text bg-primary hover:bg-accent hover:text-white focus:ring-4 focus:outline-none focus:ring-blue-300 font-medium rounded-lg text-sm w-72 px-16 py-2.5 text-center ml-2 m-6"
            >
              Guardar cambios
            </button>
            <Link className="" href={"/dashboard/insumosytrabajomanual"}>
              <button
                type=""
                className="shadow-md text-text bg-primary hover:bg-accent hover:text-white focus:ring-4 focus:outline-none focus:ring-blue-300 font-medium rounded-lg text-sm w-72 px-16 py-2.5 text-center ml-2 m-6"
              >
                Regresar
              </button>
            </Link>
            </div>
          </form>
          <FooterDashboard />
        </main>
      </div>
    </div>
  );
}

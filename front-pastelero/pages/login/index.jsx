import Link from "next/link";
import { poppins, sofia } from "@/src/lib/fonts";
import Image from "next/image";
import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { useRouter } from "next/router";
import Swal from 'sweetalert2';
import { useAuth } from "@/src/context";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

export default function Login() {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm();
  const router = useRouter();
  const [error, setError] = useState("");
  const { login } = useAuth();

  // Llegó aquí porque el servidor rechazó su token a media sesión, no
  // porque haya querido salir. Sin este aviso parecía que la app lo
  // había sacado sin razón.
  //
  // La marca NO se borra al leerla: al expirar la sesión redirigen dos
  // cosas a la vez (AdminGuard por router, y el manejo de 401 por
  // window.location), así que esta página se monta dos veces. Si el
  // primer montaje consumiera la marca, el segundo ya no mostraría
  // nada. Se borra al iniciar sesión, que es cuando deja de aplicar.
  const [sesionExpirada, setSesionExpirada] = useState(false);
  // Detalle técnico de por qué se cerró la sesión. Es temporal, para
  // dar con la causa de los cierres inesperados: la recarga borra la
  // consola, así que el dato tiene que viajar y mostrarse aquí.
  const [diag, setDiag] = useState(null);
  useEffect(() => {
    setSesionExpirada(Boolean(sessionStorage.getItem("sesionExpirada")));
    try {
      const d = sessionStorage.getItem("sesionDiag");
      if (d) setDiag(JSON.parse(d));
    } catch { /* un diagnóstico ilegible no debe estorbar el login */ }
  }, []);

  const navigate = () => {
    router.push('/');
    window.location.reload();
  };
  
  const onSubmit = async (data) => {
    try {
      const response = await fetch(`${API_BASE}/users/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await response.json();
  
      if (json.token) {
        Swal.fire({
          title: '¡Inicio de sesión exitoso!',
          text: 'Has iniciado sesión correctamente.',
          icon: 'success',
          background: '#fff1f2',
          color: '#540027', 
          timer: 2000,
          timerProgressBar: true,
        }).then(async () => {
          sessionStorage.removeItem("sesionExpirada");
          await login(json.token);
          router.push("/");
        });
      } else {
        Swal.fire({
          title: '¡Error!',
          text: 'Usuario o contraseña incorrectos.',
          icon: 'error',
          background: '#fff1f2',
          color: '#540027', 
          timer: 2000, // Tiempo en milisegundos
          timerProgressBar: true,
          showConfirmButton: false
        });
      }
    } catch (error) {
      console.error("Login error: ", error);
      // Muestra una alerta de error cuando hay un problema con la solicitud
      Swal.fire({
        title: 'Error',
        text: 'Error al iniciar sesión, por favor intente nuevamente.',
        icon: 'error',
        timer: 2000, // Tiempo en milisegundos
        timerProgressBar: true,
        showConfirmButton: false
      });
    }
  };

  return (
    <main
      className={`bg-primary min-h-screen flex flex-col justify-center items-center ${poppins.className}`}
    >
      <div className="flex mt-6 justify-center rounded-xl">
          <Link 
          href="/" 
          className="flex items-center">
          <Image
            className="h-32 w-32"
            src="/img/logo.JPG"
            width={400}
            height={400}
            alt="Logo de Pastelería El Ruiseñor"
          />
          
          <div className="flex flex-col items-center justify-center flex-grow px-2 m-6">
            <div 
            className={`text-white text-3xl ${sofia.className}`}>Pastelería</div>
            <div 
            className={`text-white text-4xl mt-3 ${sofia.className}`}>El Ruiseñor</div>
          </div>
        </Link>
      </div>
      
      <h1 className={`text-text text-2xl mt-10 ${poppins.className}`}>
        Ingresar
      </h1>

      {sesionExpirada && (
        <div className="w-11/12 md:w-10/12 lg:w-6/12 mt-6 -mb-4 bg-rose-100 border border-accent text-text p-4 rounded-xl">
          <p className="text-center">
            Tu sesión expiró. Vuelve a entrar para seguir trabajando.
          </p>
          {diag && (
            <details open className="mt-3 text-xs">
              <summary className="cursor-pointer">Detalle técnico (para reportar)</summary>
              <ul className="mt-2 space-y-1">
                <li>Pantalla/petición: <b>{diag.endpoint}</b></li>
                <li>Rol de la cuenta: <b>{diag.rol}</b></li>
                <li>Token emitido: <b>{diag.emitido}</b> (hace {diag.minutosDesdeQueSeEmitio} min)</li>
                <li>Token expira: <b>{diag.expira}</b> (le quedaban {diag.minutosDeVidaQueLeQuedaban} min)</li>
                <li>Reloj de esta computadora: <b>{diag.relojDelNavegador}</b></li>
                <li>Último inicio de sesión aquí: <b>{diag.ultimoLogin}</b></li>
              </ul>
            </details>
          )}
        </div>
      )}
      <form
        className="w-11/12 md:w-10/12 lg:w-6/12 my-10 bg-rose-100 border border-accent p-6 rounded-xl shadow-xl"
        onSubmit={handleSubmit(onSubmit)}
      >
        <div className="mb-5">
          <label
            htmlFor="email"
            className="block mb-2 text-sm font-medium text-gray-900"
          >
            Correo electrónico
          </label>
          <input
            type="email"
            id="email"
            {...register("email", {
              required: "Correo electrónico es requerido",
            })}
            className="bg-gray-50 border border-secondary text-gray-900 text-sm rounded-lg focus:ring-accent focus:border-accent block w-full p-2.5"
            placeholder="name@pasteleriaruiseñor.com"
            aria-required="true"
            aria-invalid={!!errors.email}
          />
          {errors.email && (
            <p className="text-red-600 mt-1">{errors.email.message}</p>
          )}
        </div>
        <div 
        className="mb-5">
          <label
            htmlFor="password"
            className="block mb-2 text-sm font-medium text-gray-900"
          >
            Contraseña
          </label>
          <input
            type="password"
            id="password"
            {...register("password", { required: "Contraseña es requerida" })}
            className="bg-gray-50 border border-secondary text-gray-900 text-sm rounded-lg focus:ring-accent focus:border-accent block w-full p-2.5"
            aria-required="true"
            aria-invalid={!!errors.password}
          />
          {errors.password && (
            <p className="text-red-600 mt-1">{errors.password.message}</p>
          )}
        </div>
        <div style={{ textAlign: "right", marginTop: "-0.75rem", marginBottom: "1rem" }}>
          <Link href="/recuperar-contrasena" style={{ fontSize: "0.82rem", color: "#540027", fontWeight: 600 }}>
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <div
        className="flex items-center mb-5">
          <input
            id="remember"
            type="checkbox"
            className="w-4 h-4 border border-secondary rounded bg-gray-50 focus:ring-3 focus:ring-accent"
          />
          <label
            htmlFor="remember"
            className="ml-2 text-sm font-medium text-gray-900"
          >
            Recordarme
          </label>
        </div>
        {error && <p className="text-red-600 mb-4">{error}</p>}
        <button
          type="submit"
          className="text-white bg-secondary hover:bg-accent focus:ring-4 focus:outline-none focus:ring-accent font-medium rounded-lg text-sm w-full sm:w-auto px-5 py-2.5 text-center"
        >
          Ingresar
        </button>
      </form>
    </main>
  );
}

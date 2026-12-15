import { createContext, useState, useContext, useEffect, useCallback } from "react";
import axios from "axios";

const AuthContext = createContext();

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

/**
 * Agrega `Authorization: Bearer <token>` a las llamadas a NUESTRA API
 * que no lo traigan.
 *
 * Existe porque endpoints que antes eran públicos (/recetas/recetas,
 * /insumos, /costs) ahora exigen admin, y había pantallas del dashboard
 * que los pedían sin token: la pantalla cargaba, pero el dropdown de
 * recetas o el de insumos salía vacío, sin error visible.
 *
 * Se resuelve en un solo lugar en vez de en las ~15 llamadas repartidas
 * por el dashboard, y así una llamada nueva nace ya autenticada.
 *
 * Solo toca peticiones a API_BASE: nunca manda el token a terceros
 * (Google Fonts, GCS, etc.).
 */
function urlDeNuestraApi(url) {
  return Boolean(API_BASE) && typeof url === "string" && url.startsWith(API_BASE);
}

/**
 * Una cabecera `Authorization` que no lleva token de verdad.
 *
 * Las pantallas arman la cabecera con `Bearer ${userToken}`. Si en ese
 * render `userToken` todavía es null (o se limpió al morir la sesión),
 * la plantilla produce literalmente "Bearer null" — una cabecera que
 * parece válida pero que el servidor rechaza con "Failed to authenticate
 * token", el mismo mensaje de un token corrupto. Eso mandaba a buscar el
 * problema al lugar equivocado.
 */
function bearerVacio(valor) {
  if (!valor) return true;
  const t = valor.replace(/^Bearer\s+/i, "").trim();
  return t === "" || t === "null" || t === "undefined";
}

function conTokenSiFalta(args) {
  try {
    const token = localStorage.getItem("token");
    if (!token) return args;

    const [input, init = {}] = args;
    const url = typeof input === "string" ? input : input?.url;
    if (!urlDeNuestraApi(url)) return args;

    // Si ya trae un Authorization de verdad (propio o de otro usuario),
    // se respeta. Un "Bearer null" no cuenta: se reemplaza por el token
    // guardado, que es el que la pantalla quería mandar.
    const headers = new Headers(init.headers || (typeof input === "object" ? input.headers : undefined));
    if (headers.has("Authorization") && !bearerVacio(headers.get("Authorization"))) {
      return args;
    }
    headers.set("Authorization", `Bearer ${token}`);

    return [input, { ...init, headers }];
  } catch {
    /* si algo falla aquí, la petición sale tal cual iba */
    return args;
  }
}

// `fetch` original, guardado antes de envolverlo. Se usa para verificar
// la sesión sin volver a entrar al interceptor (evita recursión).
let fetchOriginal = null;
let verificandoSesion = false;

/**
 * ¿Al token ya le pasó su propia fecha de caducidad?
 *
 * Lee el `exp` del JWT en el cliente. Esto NO es una comprobación de
 * seguridad — el payload se puede editar y quien manda es la firma que
 * valida el servidor. Sirve solo para decidir si cerrar la sesión es lo
 * correcto: un token vencido explica el 401 y sacar al usuario es lo
 * esperado; un token NO vencido que el servidor rechaza es una anomalía,
 * y ahí tirar la sesión le cuesta el trabajo que estaba haciendo.
 *
 * Ante la duda (token ilegible, sin `exp`) se asume que NO está vencido:
 * preferimos dejar a alguien dentro viendo un error a sacarlo sin causa.
 */
/**
 * Deja en sessionStorage el porqué de un cierre de sesión, para poder
 * mostrarlo en /login después de la recarga.
 *
 * Guarda fechas y duraciones, nunca el token ni su firma.
 */
function guardarDiagnostico(token, url) {
  try {
    let p = null;
    try { p = JSON.parse(atob(token.split(".")[1])); } catch { /* ilegible */ }
    const ahora = Date.now();
    sessionStorage.setItem("sesionDiag", JSON.stringify({
      endpoint: String(url || "").replace(API_BASE, ""),
      rol: p?.role ?? "(ilegible)",
      emitido: p?.iat ? new Date(p.iat * 1000).toLocaleString() : "(sin dato)",
      expira: p?.exp ? new Date(p.exp * 1000).toLocaleString() : "(sin dato)",
      minutosDeVidaQueLeQuedaban: p?.exp ? Math.round((p.exp * 1000 - ahora) / 60000) : null,
      minutosDesdeQueSeEmitio: p?.iat ? Math.round((ahora - p.iat * 1000) / 60000) : null,
      relojDelNavegador: new Date(ahora).toLocaleString(),
      ultimoLogin: (() => {
        const t = Number(localStorage.getItem("ultimoLogin"));
        return t ? `${new Date(t).toLocaleString()} (hace ${Math.round((ahora - t) / 60000)} min)` : "(nunca en este navegador)";
      })(),
    }));
  } catch {
    /* no poder diagnosticar nunca debe estorbar */
  }
}

/** `exp` del token en milisegundos, o null si no se puede leer. */
function expDe(token) {
  try {
    const p = JSON.parse(atob(token.split(".")[1]));
    return p?.exp ? p.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * ¿Vale la pena guardar este token renovado?
 *
 * Hace falta preguntarlo porque la cabecera `X-Token-Renovado` viaja en
 * respuestas que el navegador puede guardar en caché. Al reutilizar una
 * respuesta vieja, la cabecera trae un token viejo — y guardarlo a
 * ciegas pisaba el token recién obtenido al iniciar sesión. Ese era el
 * origen de los cierres de sesión: se entraba bien y un minuto después
 * el navegador tenía otra vez un token de días atrás, ya vencido.
 *
 * Solo se acepta si todavía sirve y si de verdad dura más que el actual.
 */
function tokenRenovadoEsMejor(nuevo, actual) {
  const expNuevo = expDe(nuevo);
  if (!expNuevo || expNuevo <= Date.now()) return false;
  if (!actual) return true;
  const expActual = expDe(actual);
  if (!expActual) return true;
  return expNuevo > expActual;
}

function tokenYaVencio(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    if (!payload?.exp) return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

/**
 * Cierra la sesión SOLO cuando el token de verdad dejó de servir.
 *
 * El chequeo de sesión (`GET /users/me`) corre solo al montar la app. Un
 * token dura 8 h, así que si vence con la pestaña abierta, la pantalla
 * se sigue viendo normal — con el nombre del usuario y el botón "Cerrar
 * sesión" — y cada acción falla sin explicar que hay que volver a entrar.
 *
 * Pero un 401 suelto NO alcanza para concluir que la sesión murió: un
 * endpoint puede responder 401 por sus propios motivos, y sacar al
 * usuario por eso es peor que el problema original — pierde lo que
 * estaba capturando. Así que ante un 401 se vuelve a preguntar por
 * `/users/me`: si contesta bien, la sesión vive y aquí no pasó nada; el
 * error lo muestra la pantalla como cualquier otro.
 *
 * Solo actúa si creíamos tener sesión (hay token guardado): así un
 * cliente anónimo que toque un endpoint protegido nunca acaba en /login.
 */
async function sesionMuertaSiHace401(res, url) {
  try {
    if (res.status !== 401 || !urlDeNuestraApi(url)) return;
    const token = localStorage.getItem("token");
    if (!token) return;

    // Si el que falló fue el propio chequeo de sesión, no hay nada que
    // reconfirmar: el veredicto ya es ese.
    const esChequeoDeSesion = url.startsWith(`${API_BASE}/users/me`);
    if (!esChequeoDeSesion) {
      if (verificandoSesion) return;
      verificandoSesion = true;
      try {
        const r = await (fetchOriginal || fetch)(`${API_BASE}/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          // La sesión está viva: el 401 era de ese endpoint, no del token.
          console.warn(
            `[sesión] ${url} respondió 401 pero la sesión sigue válida. No se cierra sesión.`
          );
          return;
        }
      } catch {
        // Sin red no se puede concluir nada: mejor no sacar a nadie.
        return;
      } finally {
        verificandoSesion = false;
      }
    }

    // El servidor rechaza el token. Si además YA VENCIÓ por su propia
    // fecha, todo cuadra: se cierra la sesión. Pero si NO ha vencido,
    // estamos ante una anomalía (el servidor rechaza un token que
    // debería ser válido) y sacar al usuario no la arregla: solo le
    // cuesta lo que estaba capturando. En ese caso se deja dentro y se
    // deja constancia ruidosa de lo que pasó.
    if (!tokenYaVencio(token)) {
      console.error(
        `[sesión] ANOMALÍA: el servidor rechazó (401) un token que todavía NO ha vencido. ` +
        `Endpoint: ${url}. No se cierra la sesión. ` +
        `Reporta esto junto con el resultado de: JSON.parse(atob(localStorage.getItem("token").split(".")[1]))`
      );
      return;
    }

    // Se guarda el porqué ANTES de redirigir: la recarga borra la
    // consola, así que si no sobrevive aquí, la evidencia se pierde —
    // que es justo lo que venía pasando al intentar diagnosticarlo.
    guardarDiagnostico(token, url);

    localStorage.removeItem("token");
    // El motivo va en sessionStorage y no en la URL porque AdminGuard
    // también redirige a /login al quedarse sin sesión, y gana la
    // carrera: se llevaría el `?sesion=expirada` por delante.
    sessionStorage.setItem("sesionExpirada", "1");
    if (window.location.pathname === "/login") return;
    window.location.replace("/login");
  } catch {
    /* no poder redirigir nunca debe romper la petición */
  }
}

/**
 * AuthProvider
 *
 * Nunca confía en el payload del JWT leído en el cliente: cada vez que
 * carga la app o cambia el token, pregunta a `GET /users/me` (endpoint
 * protegido). El backend verifica la firma del token y devuelve el
 * usuario tal como está en la BD — incluyendo el `role` real. Así un
 * atacante que edite su localStorage no puede ganar rol de admin.
 */
export function AuthProvider({ children }) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [userId, setUserId] = useState(null);
  const [userEmail, setUserEmail] = useState(null);
  const [userToken, setUserToken] = useState(null);
  const [userName, setUserName] = useState(null);
  const [userPhone, setUserPhone] = useState(null);
  // Mientras loading sea true, los route-guards deben esperar antes de
  // redirigir; así evitamos un "parpadeo" hacia /login en el primer render.
  const [loading, setLoading] = useState(true);

  const clearAuth = useCallback(() => {
    setIsLoggedIn(false);
    setIsAdmin(false);
    setUserRole(null);
    setUserId(null);
    setUserEmail(null);
    setUserName(null);
    setUserPhone(null);
    setUserToken(null);
  }, []);

  const fetchMe = useCallback(async (token) => {
    if (!token) {
      clearAuth();
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        // Aquí no hay alternativa: sin `/users/me` no se puede saber
        // quién es el usuario, así que se trata como sesión cerrada.
        // Pero si el token NO había vencido, dejamos constancia: es la
        // pista de que algo lo está invalidando antes de tiempo.
        if (res.status === 401) {
          guardarDiagnostico(token, `${API_BASE}/users/me`);
          if (!tokenYaVencio(token)) {
            console.error(
              "[sesión] ANOMALÍA: /users/me rechazó (401) un token que todavía NO ha vencido. " +
              "Esto no es una expiración normal."
            );
          }
        }
        localStorage.removeItem("token");
        clearAuth();
        return;
      }
      const { data } = await res.json();
      setIsLoggedIn(true);
      setIsAdmin(data.role === "admin");
      setUserRole(data.role || null);
      setUserId(data._id);
      setUserEmail(data.email);
      setUserName(data.name);
      setUserPhone(data.phone);
      setUserToken(token);
    } catch (err) {
      console.error("Error validando sesión:", err);
      clearAuth();
    } finally {
      setLoading(false);
    }
  }, [clearAuth]);

  // ── Renovación deslizante de sesión ──
  //
  // El back devuelve un token fresco en la cabecera `X-Token-Renovado`
  // cuando al actual ya le pasó la mitad de su vida. Se intercepta
  // `fetch` una sola vez, aquí, en lugar de tocar las decenas de
  // llamadas repartidas por la app: cualquiera de ellas sirve para
  // mantener viva la sesión de quien está trabajando.
  //
  // Antes el token duraba 1 h sin forma de renovarse, así que sacaba al
  // usuario a mitad del trabajo — en el mostrador, a mitad de un cobro.
  useEffect(() => {
    if (typeof window === "undefined" || window.__fetchRenovacion) return;
    const original = window.fetch.bind(window);
    fetchOriginal = original;

    window.fetch = async (...args) => {
      args = conTokenSiFalta(args);
      const res = await original(...args);
      try {
        const nuevo = res.headers?.get?.("X-Token-Renovado");
        const actual = localStorage.getItem("token");
        if (nuevo && nuevo !== actual && tokenRenovadoEsMejor(nuevo, actual)) {
          localStorage.setItem("token", nuevo);
          setUserToken(nuevo);
        }
      } catch {
        /* una cabecera ilegible nunca debe romper la petición */
      }
      const [input] = args;
      sesionMuertaSiHace401(res, typeof input === "string" ? input : input?.url);
      return res;
    };

    window.__fetchRenovacion = true;
  }, []);

  // Mismo trato para axios, que no pasa por `window.fetch` (usa XHR):
  // sin esto, las pantallas del dashboard escritas con axios se quedarían
  // sin token igual que las de fetch.
  useEffect(() => {
    if (typeof window === "undefined" || window.__axiosAuth) return;

    axios.interceptors.request.use((config) => {
      try {
        const token = localStorage.getItem("token");
        if (!token) return config;
        const url = config.baseURL ? `${config.baseURL}${config.url || ""}` : config.url;
        if (!urlDeNuestraApi(url)) return config;
        if (config.headers?.Authorization) return config;
        config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
      } catch {
        /* la petición sale tal cual iba */
      }
      return config;
    });

    axios.interceptors.response.use(
      (res) => {
        try {
          const nuevo = res?.headers?.["x-token-renovado"];
          const actual = localStorage.getItem("token");
          if (nuevo && nuevo !== actual && tokenRenovadoEsMejor(nuevo, actual)) {
            localStorage.setItem("token", nuevo);
            setUserToken(nuevo);
          }
        } catch {
          /* una cabecera ilegible nunca debe romper la respuesta */
        }
        return res;
      },
      (error) => {
        // axios manda los 401 por el carril de error, no por el de éxito.
        if (error?.response) {
          sesionMuertaSiHace401(error.response, error.config?.url);
        }
        return Promise.reject(error);
      }
    );

    window.__axiosAuth = true;
  }, []);

  // Va DESPUÉS de instalar los interceptores, a propósito: React corre
  // los efectos en orden de declaración, y si el chequeo de sesión sale
  // antes, su `fetch` usa el original — sin token inyectado, sin
  // renovación y sin detección de 401. Justo la llamada que más
  // necesita ese manejo se lo estaba saltando.
  useEffect(() => {
    const token = typeof window !== "undefined"
      ? localStorage.getItem("token")
      : null;
    fetchMe(token);
  }, [fetchMe]);

  const login = async (token) => {
    localStorage.setItem("token", token);
    // Marca de cuándo se entró de verdad. Sin esto no se puede
    // distinguir "el token murió por viejo" de "se guardó uno nuevo y
    // aun así fue rechazado", que son fallas muy distintas.
    try { localStorage.setItem("ultimoLogin", String(Date.now())); } catch {}
    setLoading(true);
    await fetchMe(token);
  };

  const logout = () => {
    localStorage.removeItem("token");
    clearAuth();
  };

  return (
    <AuthContext.Provider
      value={{
        isLoggedIn,
        isAdmin,
        userRole,
        userId,
        userEmail,
        userName,
        userPhone,
        userToken,
        loading,
        login,
        logout,
        setIsLoggedIn,
        setIsAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth debe ser utilizado dentro de un AuthProvider");
  }
  return context;
}

export { AuthContext };

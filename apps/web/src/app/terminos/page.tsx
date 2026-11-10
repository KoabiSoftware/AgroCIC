import Link from "next/link";
import { Brand } from "@/components/brand";
export default function Terms() {
  return (
    <main className="legal-page">
      <Brand />
      <div className="kicker">
        <span />
        USO DE LA PLATAFORMA
      </div>
      <h1>Términos de uso.</h1>
      <div className="legal-note">
        <strong>Documento de la versión de desarrollo</strong>
        <p>
          El responsable del servicio debe adaptar y revisar este texto antes de
          publicar la plataforma para terceros.
        </p>
      </div>
      <h2>Tu cuenta</h2>
      <p>
        Mantén tus credenciales de acceso de forma privada y registra
        información que corresponda a tus cultivos. Cada cuenta puede crear
        varios espacios de cultivo con historiales separados.
      </p>
      <h2>Observaciones y orientación</h2>
      <p>
        Una fotografía o una observación aislada no confirman por sí solas la
        causa de un problema. La plataforma distingue los datos aportados, la
        orientación inicial y las revisiones realizadas por un agrónomo. Los
        planes deben interpretarse con su contexto y estado de revisión.
      </p>
      <h2>Registros de actividades</h2>
      <p>
        Marca una labor como realizada únicamente cuando se haya ejecutado.
        Puedes registrar una ejecución parcial y describir qué quedó pendiente.
        Abrir una guía o completar una capacitación no registra una aplicación
        en tu cultivo.
      </p>
      <h2>Disponibilidad y configuración</h2>
      <p>
        Algunas funciones necesitan conexión, una cuenta configurada y servicios
        habilitados por el responsable del despliegue. Los registros móviles
        pendientes muestran su estado hasta que puedan sincronizarse.
      </p>
      <h2>Información y derechos</h2>
      <p>
        Revisa la{" "}
        <Link href="/privacidad" style={{ textDecoration: "underline" }}>
          política de privacidad
        </Link>{" "}
        para conocer qué datos utiliza la plataforma y las opciones para
        administrarlos.
      </p>
      <Link className="button button-forest" href="/">
        Volver a AgroCIC
      </Link>
    </main>
  );
}

import Link from "next/link";
import { Brand } from "@/components/brand";
export default function Contact() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const validContact =
    contact &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) &&
    !contact.includes("example.");
  return (
    <main className="legal-page">
      <Brand />
      <div className="kicker">
        <span />
        ESTAMOS PARA ORIENTARTE
      </div>
      <h1>Conversemos sobre tu cultivo.</h1>
      <p>
        Si ya tienes una cuenta, registra tu observación dentro de AgroCIC para
        conservar la fotografía, el contexto y el seguimiento en el cultivo
        correcto.
      </p>
      <h2>Solicitar una revisión</h2>
      <p>
        Abre un reporte desde tu espacio, comprueba la información y selecciona
        “Solicitar revisión”. Su estado se actualizará conforme avance el
        acompañamiento del agrónomo asignado.
      </p>
      <Link className="button button-forest" href="/auth/ingresar">
        Ingresar a mi cuenta
      </Link>
      <div className="legal-note">
        <h2 style={{ marginTop: 0 }}>Contacto del servicio</h2>
        {validContact ? (
          <p>
            Escríbenos a{" "}
            <a
              href={"mailto:" + contact}
              style={{ textDecoration: "underline", fontWeight: 700 }}
            >
              {contact}
            </a>
            . Para revisar un caso del cultivo, registra también la observación
            dentro de tu cuenta.
          </p>
        ) : (
          <p>
            El canal de atención general será publicado por el responsable de
            esta implementación.
          </p>
        )}
      </div>
      <Link className="text-link" href="/">
        Volver al inicio
      </Link>
    </main>
  );
}

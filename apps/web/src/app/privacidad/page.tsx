import Link from "next/link";
import { Brand } from "@/components/brand";
export default function Privacy() {
  return (
    <main className="legal-page">
      <Brand />
      <div className="kicker">
        <span />
        TU INFORMACIÓN
      </div>
      <h1>Privacidad y datos.</h1>
      <p>
        AgroCIC organiza la información que proporcionas sobre tu cuenta y tus
        cultivos para que puedas consultarla, registrar observaciones y solicitar
        orientación agronómica.
      </p>
      <div className="legal-note">
        <strong>Versión de desarrollo</strong>
        <p>
          El responsable del despliegue debe completar sus datos de contacto,
          plazos de conservación y las condiciones aplicables antes de abrir el
          servicio al público.
        </p>
      </div>
      <h2>Qué información se registra</h2>
      <ul>
        <li>
          Datos de la cuenta: nombre, correo electrónico y teléfono opcional.
        </li>
        <li>
          Cultivos, parcelas, ubicación que decidas compartir y fechas de las
          labores.
        </li>
        <li>
          Observaciones, fotografías, documentos y solicitudes de revisión.
        </li>
        <li>Preferencias y progreso en los contenidos de aprendizaje.</li>
      </ul>
      <h2>Cómo se utiliza</h2>
      <p>
        Para mantener tu historial, organizar tareas y facilitar la revisión de
        los cultivos asignados a un agrónomo. Las imágenes y documentos se
        conservan en almacenamiento privado y se consultan mediante accesos
        temporales. La ubicación no se recopila de forma continua.
      </p>
      <h2>Acceso a tu información</h2>
      <p>
        Tu cuenta accede a sus propios cultivos. Los agrónomos acceden a los
        cultivos que el administrador les asigna para su acompañamiento. Las
        funciones de administración están restringidas a personas autorizadas.
      </p>
      <h2>Tus opciones</h2>
      <p>
        Puedes actualizar tu perfil, gestionar tus preferencias, exportar el
        historial de un cultivo y solicitar la eliminación de la cuenta desde la
        configuración disponible. El responsable del servicio debe informar
        cualquier obligación de conservación que aplique en su implementación.
      </p>
      <h2>Sesión y recursos locales</h2>
      <p>
        El sitio conserva la sesión de acceso en el navegador mediante Supabase
        Auth. La app móvil puede guardar registros pendientes en el dispositivo
        para enviarlos cuando recuperes la conexión. No se incluyen herramientas
        publicitarias ni seguimiento comercial en este proyecto.
      </p>
      <Link href="/" className="button button-forest">
        Volver a AgroCIC
      </Link>
    </main>
  );
}

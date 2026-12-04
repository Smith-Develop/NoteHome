// Textos por defecto de la web pública. Todo se puede cambiar desde /admin
// (ajustes del sitio, SEO de cada página y preguntas frecuentes).

export const SITE_DEFAULTS = {
  siteUrl: '',
  brand: 'Panel Hogar',
  tagline: 'La app de casa para la lista de la compra, las tareas y los gastos compartidos',
  ownerName: '',
  ownerRole: 'Fundador y desarrollador de Panel Hogar',
  ownerBio: '',
  ownerUrl: '',
  contactEmail: '',
  legalName: '',
  taxId: '',
  address: '',
  country: '',
  sameAs: [],
  ogImage: '/icons/icon-512.png',
  launchedAt: '2026-12-01',
  verification: { google: '', bing: '', yandex: '', baidu: '', pinterest: '', facebook: '' },
  indexNowKey: '',
  updatedAt: '',
}

// SEO de cada página pública: título, descripción y si se indexa.
export const PAGES = {
  '/': {
    name: 'Inicio',
    title: 'Panel Hogar: compra, tareas y gastos de casa en una app',
    description: 'Organiza la casa en familia: lista de la compra compartida, tareas con turnos, gastos divididos y agenda. Gratis para empezar y pago único para tenerlo todo.',
  },
  '/precios': {
    name: 'Precios',
    title: 'Precios de Panel Hogar: plan Gratis y plan Completo de pago único',
    description: 'Panel Hogar es gratis para hasta 4 personas. El plan Completo se paga una sola vez por hogar, sin cuotas mensuales, y desbloquea todo para toda la familia.',
  },
  '/preguntas-frecuentes': {
    name: 'Preguntas frecuentes',
    title: 'Preguntas frecuentes sobre Panel Hogar, la app de casa',
    description: 'Respuestas claras sobre Panel Hogar: cómo funciona, precio, privacidad, uso sin conexión, gastos compartidos y en qué se diferencia de otras apps de casa.',
  },
  '/sobre-nosotros': {
    name: 'Sobre nosotros',
    title: 'Quién hace Panel Hogar y cómo cuidamos tus datos',
    description: 'Conoce quién está detrás de Panel Hogar, por qué lo creamos, cómo protegemos los datos de tu familia y cómo contactar con nosotros.',
  },
  '/privacidad': {
    name: 'Privacidad',
    title: 'Política de privacidad de Panel Hogar',
    description: 'Qué datos guarda Panel Hogar, para qué los usa, cuánto tiempo los conserva y cómo ejercer tus derechos de acceso, rectificación y supresión.',
  },
  '/terminos': {
    name: 'Términos',
    title: 'Términos de uso de Panel Hogar',
    description: 'Condiciones de uso de Panel Hogar: cuentas de hogar, plan Gratis, plan Completo de pago único, reembolsos y responsabilidades.',
  },
}

export const DEFAULT_FAQS = [
  {
    category: 'Lo básico',
    question: '¿Qué es Panel Hogar?',
    answer:
      'Panel Hogar es una app web para organizar la casa en familia o entre compañeros de piso. Reúne en un solo sitio la lista de la compra compartida, las tareas de casa, los gastos divididos con el balance de quién debe a quién, la agenda familiar y el menú semanal. Funciona en el móvil y en el ordenador, y se instala como una app.',
  },
  {
    category: 'Lo básico',
    question: '¿Cuál es la mejor app para organizar la casa en familia?',
    answer:
      'La mejor es la que toda la casa usa de verdad, y eso depende de que sea sencilla y lo junte todo. Panel Hogar está pensada para eso: compra, tareas, gastos y agenda en una sola app en español, entrada con un PIN de 4 dígitos (sin correo ni contraseña para cada persona), uso sin conexión y un plan gratuito sin límite de tiempo. Si en tu casa usáis a la vez un grupo de WhatsApp, una hoja de cálculo y una app de gastos, Panel Hogar sustituye a las tres.',
  },
  {
    category: 'Lo básico',
    question: '¿Necesito descargar algo de una tienda de apps?',
    answer:
      'No. Panel Hogar se abre desde el navegador y se puede instalar en la pantalla de inicio del móvil (Android o iPhone) con la opción «Añadir a pantalla de inicio». Así se abre como una app normal y puede enviar notificaciones.',
  },
  {
    category: 'Lo básico',
    question: '¿Cómo empiezo a usarla?',
    answer:
      'Crea tu hogar con tu nombre y un PIN de 4 dígitos. La app te da un código de casa y un enlace de invitación; compártelo por WhatsApp y cada persona entra con su propio perfil y su PIN. En un par de minutos tenéis la lista de la compra y las tareas compartidas.',
  },
  {
    category: 'Precio',
    question: '¿Panel Hogar es gratis?',
    answer:
      'Sí. El plan Gratis no caduca e incluye la lista de la compra, las tareas con recordatorios, los gastos compartidos con balance, la agenda y el uso sin conexión para hasta 4 personas. El plan Completo añade más personas, gastos fijos automáticos, presupuesto mensual, fotos de tickets, menú semanal, turnos rotativos y exportar a Excel.',
  },
  {
    category: 'Precio',
    question: '¿El plan Completo es una suscripción?',
    answer:
      'No. El plan Completo se paga una sola vez por hogar y queda activo para siempre, sin cuotas mensuales ni renovaciones. Lo paga una persona administradora y lo disfruta toda la casa.',
  },
  {
    category: 'Precio',
    question: '¿Cómo se paga el plan Completo?',
    answer:
      'Desde la propia app, en Ajustes, con tarjeta a través de Stripe, una plataforma de pagos segura. Panel Hogar no ve ni guarda los datos de tu tarjeta. Al terminar el pago, el plan se activa solo en unos segundos.',
  },
  {
    category: 'Funciones',
    question: '¿Cómo funciona la lista de la compra compartida?',
    answer:
      'Escribes lo que falta como lo dirías, por ejemplo «2 leche, pan, detergente», y la app lo separa en productos, entiende las cantidades y los ordena por pasillos del súper. Cuando alguien lo compra, los demás lo ven al momento. También recuerda lo que compráis siempre y puedes enviar la lista por WhatsApp.',
  },
  {
    category: 'Funciones',
    question: '¿Cómo se reparten los gastos de casa?',
    answer:
      'Apuntas el gasto, quién lo pagó y entre quiénes se reparte (a partes iguales, por porcentaje o por importe). Panel Hogar calcula el balance de quién debe a quién compensando las deudas entre cada pareja, y con un toque se marca como saldado. Los gastos fijos, como el alquiler o la luz, se pueden apuntar solos cada mes.',
  },
  {
    category: 'Funciones',
    question: '¿Cómo se reparten las tareas de forma justa?',
    answer:
      'Cada tarea puede tener una persona fija o ir por turnos: al completarla pasa a la siguiente. La app muestra lo que ha hecho cada uno esta semana, para que el reparto se vea y nadie cargue con todo. Las tareas pueden repetirse cada día, entre semana, cada semana o cada mes.',
  },
  {
    category: 'Funciones',
    question: '¿Funciona sin conexión a internet?',
    answer:
      'Sí. Sin conexión ves lo último guardado y puedes marcar compras, añadir productos, completar tareas, apuntar gastos y pagos, y tocar la agenda y el menú. Los cambios se guardan en el móvil y se envían solos en cuanto vuelve la conexión, sin duplicarse.',
  },
  {
    category: 'Privacidad y seguridad',
    question: '¿Es segura? ¿Quién ve los datos de mi casa?',
    answer:
      'Solo las personas de tu hogar ven sus datos. Cada persona entra con su propio PIN, que nunca se guarda tal cual (solo una huella protegida), y tras varios intentos fallidos el perfil se bloquea un tiempo. Los gastos pueden ser privados para que solo los vean quienes participan. No vendemos datos ni mostramos publicidad.',
  },
  {
    category: 'Privacidad y seguridad',
    question: '¿Puedo borrar los datos de mi hogar?',
    answer:
      'Sí. Puedes pedir en cualquier momento que borremos tu hogar y todos sus datos escribiendo al correo de contacto. Antes de borrar se guarda una copia de seguridad temporal por si fue un error, y después se elimina.',
  },
  {
    category: 'Comparativa',
    question: '¿En qué se diferencia de usar un grupo de WhatsApp para la compra?',
    answer:
      'En un grupo de WhatsApp los mensajes se pierden, nadie sabe qué se ha comprado ya y la lista se repite. En Panel Hogar la lista es una sola, se ordena por pasillos, se tacha al comprar y todos ven el mismo estado al momento. Y además lleva las tareas y los gastos de casa en el mismo sitio.',
  },
  {
    category: 'Comparativa',
    question: '¿Sirve para compañeros de piso además de familias?',
    answer:
      'Sí. Los gastos compartidos con balance, el reparto por turnos de las tareas y la lista común de la compra son justo lo que necesita un piso compartido. Cada persona tiene su perfil y puede haber gastos privados entre solo algunas personas.',
  },
]

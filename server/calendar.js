// Agenda familiar: cuándo ocurre un evento que se repite.
// Las fechas son textos AAAA-MM-DD en la hora local del servidor.

export const REPEATS = new Set(['none', 'weekly', 'monthly', 'yearly'])

function parts(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map(Number)
  return { y, m, d, weekday: new Date(y, m - 1, d, 12).getDay() }
}

// ¿El evento ocurre el día `day`? Los que se repiten empiezan en su fecha.
export function occursOn(event, day) {
  if (!event?.date || !day) return false
  if (event.repeat === 'none' || !event.repeat) return event.date === day
  if (day < event.date) return false
  const a = parts(event.date)
  const b = parts(day)
  if (event.repeat === 'weekly') return a.weekday === b.weekday
  if (event.repeat === 'monthly') {
    // El 31 de cada mes cae en el último día de los meses más cortos.
    const lastDay = new Date(b.y, b.m, 0).getDate()
    return b.d === Math.min(a.d, lastDay)
  }
  if (event.repeat === 'yearly') {
    // Los cumpleaños del 29 de febrero se celebran el 28 en los años no bisiestos.
    if (a.m === 2 && a.d === 29 && b.m === 2) return b.d === new Date(b.y, 2, 0).getDate()
    return a.m === b.m && a.d === b.d
  }
  return false
}

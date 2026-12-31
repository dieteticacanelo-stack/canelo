// Aviso de vacaciones: se muestra solo del 31/12 a las 13 h hasta el 10/01 inclusive (hora de Argentina).
const DESDE = Date.parse("2026-12-31T13:00:00-03:00");
const HASTA = Date.parse("2027-01-11T00:00:00-03:00");

export function vacationActive(now = Date.now()) {
  try {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("vacaciones") === "1") return true;
  } catch {
    // sin window
  }
  return now >= DESDE && now < HASTA;
}

export default function VacationNotice() {
  if (!vacationActive()) return null;
  return (
    <div className="vacation-notice" role="note">
      <strong>🌴 En este momento estamos descansando, volvemos el lunes 11/01.</strong>
      <span>Podés hacer tu pedido y en cuanto estemos de nuevo lo preparamos y lo mandamos.</span>
    </div>
  );
}

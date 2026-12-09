import { useEffect, useState } from 'react'
import { apiRequest, mapSolicitudTransporte } from '../api/client.js'
import { useAuth } from '../context/useAuth.js'

function LogisticaDashboardPage() {
  const { session } = useAuth()
  const [solicitudes, setSolicitudes] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorApi, setErrorApi] = useState('')
  const [operatingId, setOperatingId] = useState('')
  const [notice, setNotice] = useState({ id: '', message: '' })

  useEffect(() => {
    let active = true
    let requestPending = false
    let initialLoad = true

    async function cargarSolicitudes() {
      if (requestPending) return
      requestPending = true
      try {
        const result = await apiRequest(
          '/transporte/solicitudes?disponibles=false',
          { token: session.token },
        )
        if (active) {
          setSolicitudes(result.map(mapSolicitudTransporte))
          setErrorApi('')
        }
      } catch (error) {
        if (active) setErrorApi(error.message)
      } finally {
        requestPending = false
        if (active && initialLoad) {
          setLoading(false)
          initialLoad = false
        }
      }
    }

    function actualizarSiVisible() {
      if (document.visibilityState === 'visible') {
        void cargarSolicitudes()
      }
    }

    void cargarSolicitudes()
    const refreshInterval = window.setInterval(actualizarSiVisible, 5000)
    window.addEventListener('focus', actualizarSiVisible)
    document.addEventListener('visibilitychange', actualizarSiVisible)

    return () => {
      active = false
      window.clearInterval(refreshInterval)
      window.removeEventListener('focus', actualizarSiVisible)
      document.removeEventListener('visibilitychange', actualizarSiVisible)
    }
  }, [session.token])

  async function aceptarRuta(id) {
    setErrorApi('')
    setOperatingId(id)
    try {
      const result = await apiRequest(
        `/transporte/solicitudes/${encodeURIComponent(id)}/aceptacion`,
        { method: 'POST', token: session.token },
      )
      setSolicitudes((current) =>
        current.map((item) =>
          item.id === id ? mapSolicitudTransporte(result) : item,
        ),
      )
    } catch (error) {
      setErrorApi(error.message)
    } finally {
      setOperatingId('')
    }
  }

  async function actualizarEstado(id, action) {
    if (
      action === 'corregir' &&
      !window.confirm(
        '¿Corregir la entrega registrada por error? La solicitud volverá a "Recogida" y tendrás que marcar la entrega nuevamente.',
      )
    ) {
      return
    }

    setErrorApi('')
    setNotice({ id: '', message: '' })
    setOperatingId(id)
    const endpoints = {
      recoger: 'recoger',
      entregar: 'entregar',
      corregir: 'corregir-entrega',
    }
    try {
      const result = await apiRequest(
        `/transporte/solicitudes/${encodeURIComponent(id)}/${endpoints[action]}`,
        { method: 'POST', token: session.token },
      )
      setSolicitudes((current) =>
        current.map((item) =>
          item.id === id ? mapSolicitudTransporte(result) : item,
        ),
      )
      if (action === 'corregir') {
        setNotice({
          id,
          message: 'Entrega corregida. Marca nuevamente la entrega cuando corresponda.',
        })
      }
    } catch (error) {
      setErrorApi(error.message)
    } finally {
      setOperatingId('')
    }
  }

  function textoEstado(estado) {
    const estados = {
      DISPONIBLE: 'Disponible',
      ASIGNADA: 'Asignada',
      RECOGIDA: 'Recogida',
      ENTREGADA: 'Entregada',
    }
    return estados[estado] || estado
  }

  return (
    <main className="access-page section-padding prototipo-page">
      <header className="access-heading">
        <p className="eyebrow">Logística</p>
        <h1>Solicitudes de transporte</h1>
      </header>
      {errorApi && (
        <p className="form-error-summary" role="alert">
          {errorApi}
        </p>
      )}
      {loading ? (
        <p role="status">Cargando solicitudes…</p>
      ) : solicitudes.length ? (
        <section
          aria-label="Solicitudes de transporte"
          className="rutas-grid"
        >
          {solicitudes.map((solicitud) => (
            <article className="ruta-card" key={solicitud.id}>
              <div className="ruta-card-heading">
                <span className="lote-badge">{solicitud.categoria}</span>
                <span className={`ruta-estado ruta-estado-${solicitud.estado.toLowerCase()}`}>
                  {textoEstado(solicitud.estado)}
                </span>
              </div>
              <h2>{solicitud.descripcion}</h2>
              <p className="lote-peso">{solicitud.pesoKg} kg</p>
              <dl className="ruta-detalles">
                <div>
                  <dt>Punto de recojo</dt>
                  <dd>{solicitud.puntoRecojo}</dd>
                </div>
                <div>
                  <dt>Punto de entrega</dt>
                  <dd>{solicitud.puntoEntrega}</dd>
                </div>
                <div>
                  <dt>Conservación</dt>
                  <dd>
                    {solicitud.requiereFrio
                      ? 'Requiere cooler o caja térmica'
                      : 'No requiere cadena de frío'}
                  </dd>
                </div>
              </dl>
              {solicitud.estado === 'DISPONIBLE' ? (
                <button
                  className="button button-primary"
                  disabled={operatingId === solicitud.id}
                  onClick={() => aceptarRuta(solicitud.id)}
                  type="button"
                >
                  {operatingId === solicitud.id ? 'Aceptando…' : 'Aceptar ruta'}
                </button>
              ) : solicitud.estado === 'ASIGNADA' ? (
                <button
                  className="button button-primary"
                  disabled={operatingId === solicitud.id}
                  onClick={() => actualizarEstado(solicitud.id, 'recoger')}
                  type="button"
                >
                  {operatingId === solicitud.id ? 'Registrando…' : 'Marcar recogida'}
                </button>
              ) : solicitud.estado === 'RECOGIDA' ? (
                <>
                  {notice.id === solicitud.id && (
                    <p className="form-message" role="status">
                      {notice.message}
                    </p>
                  )}
                  <button
                    className="button button-primary"
                    disabled={operatingId === solicitud.id}
                    onClick={() => actualizarEstado(solicitud.id, 'entregar')}
                    type="button"
                  >
                    {operatingId === solicitud.id
                      ? 'Registrando…'
                      : 'Marcar entrega'}
                  </button>
                </>
              ) : solicitud.estado === 'ENTREGADA' ? (
                <>
                  <p className="form-message" role="status">
                    {solicitud.estadoLote === 'COMPLETADO'
                      ? 'Recepción confirmada por el comedor.'
                      : 'Entrega registrada.'}
                  </p>
                  {solicitud.estadoLote === 'RESERVADO' &&
                    solicitud.conductorId === session.userId && (
                    <button
                      className="button button-secondary"
                      disabled={operatingId === solicitud.id}
                      onClick={() =>
                        actualizarEstado(solicitud.id, 'corregir')
                      }
                      type="button"
                    >
                      Corregir entrega
                    </button>
                  )}
                </>
              ) : (
                <p className="form-message" role="status">
                  Solicitud asignada a tu cuenta.
                </p>
              )}
            </article>
          ))}
        </section>
      ) : (
        <p className="prototipo-empty" role="status">
          No hay solicitudes de transporte disponibles.
        </p>
      )}
    </main>
  )
}

export default LogisticaDashboardPage

import { Link, useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import {
  apiRequest,
  mapComedorReserva,
  mapLote,
} from '../api/client.js'
import { useAuth } from '../context/useAuth.js'

function formatearVencimiento(valor) {
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return 'Fecha no disponible'
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(fecha)
}

function NavegacionDetalle() {
  return (
    <nav aria-label="Navegación del prototipo" className="prototipo-nav">
      <Link className="button button-primary" to="/comedor/dashboard">
        Ver lotes disponibles
      </Link>
    </nav>
  )
}

function estadoTransporteTexto(estado) {
  const estados = {
    DISPONIBLE: 'Esperando que un voluntario acepte el transporte.',
    ASIGNADA: 'Transporte asignado; pendiente de recojo.',
    RECOGIDA: 'Lote recogido; pendiente de entrega.',
    ENTREGADA: 'Entrega registrada. Confirma la recepción.',
  }
  return estados[estado] || ''
}

const UMBRAL_ALERTA_DIFERENCIA_PESO = 10

function calcularDiferenciaPeso(pesoPublicado, pesoRecibido) {
  if (!pesoRecibido.trim()) return null

  const publicado = Number(pesoPublicado)
  const recibido = Number(pesoRecibido)
  if (
    !Number.isFinite(publicado) ||
    publicado <= 0 ||
    !Number.isFinite(recibido)
  ) {
    return null
  }

  const diferenciaKg =
    Math.round(Math.abs(recibido - publicado) * 100) / 100
  if (diferenciaKg === 0) return null

  const porcentaje = Math.round((diferenciaKg / publicado) * 1000) / 10
  return {
    porcentaje,
    direccion: recibido < publicado ? 'menos' : 'más',
    esAlta: porcentaje >= UMBRAL_ALERTA_DIFERENCIA_PESO,
  }
}

function AccionConfirmarRecepcion({ lote, onConfirmar }) {
  const [mostrarFormulario, setMostrarFormulario] = useState(false)
  const [pesoRecibido, setPesoRecibido] = useState('')
  const [temperaturaRecibida, setTemperaturaRecibida] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const diferenciaPeso = calcularDiferenciaPeso(lote.pesoKg, pesoRecibido)

  async function confirmar() {
    setError('')
    const peso = Number(pesoRecibido)
    if (!pesoRecibido || !Number.isFinite(peso) || peso <= 0) {
      setError('Ingresa un peso recibido mayor que 0 kg.')
      return
    }

    const temperatura = temperaturaRecibida.trim() === ''
      ? null
      : Number(temperaturaRecibida)
    if (
      lote.requiereFrio &&
      (temperatura === null || !Number.isFinite(temperatura))
    ) {
      setError('Ingresa una temperatura válida para este lote.')
      return
    }

    setGuardando(true)
    try {
      await onConfirmar(lote.id, {
        received_weight_kg: peso,
        received_temperature_c: lote.requiereFrio ? temperatura : null,
      })
      setMostrarFormulario(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setGuardando(false)
    }
  }

  if (!mostrarFormulario) {
    return (
      <button
        className="button button-primary"
        onClick={() => setMostrarFormulario(true)}
        type="button"
      >
        Confirmar recepción
      </button>
    )
  }

  return (
    <div className="recepcion-form">
      {error && (
        <p className="form-error-summary" role="alert">
          {error}
        </p>
      )}
      <p className="form-message">
        Peso publicado:{' '}
        {Number(lote.pesoKg).toLocaleString('es-PE', {
          maximumFractionDigits: 2,
        })}{' '}
        kg
      </p>
      <label className="lote-campo" htmlFor={`receivedWeight-${lote.id}`}>
        Peso recibido (kg)
        <input
          id={`receivedWeight-${lote.id}`}
          min="0.01"
          step="0.01"
          type="number"
          value={pesoRecibido}
          onChange={(event) => setPesoRecibido(event.target.value)}
        />
      </label>
      {diferenciaPeso && (
        <p
          className={
            diferenciaPeso.esAlta
              ? 'form-message peso-diferencia-alta'
              : 'form-message'
          }
          role="status"
        >
          {diferenciaPeso.esAlta && (
            <span aria-label="Alerta por diferencia alta" role="img">
              ⚠️{' '}
            </span>
          )}
          Diferencia: {diferenciaPeso.porcentaje.toFixed(1)}%{' '}
          {diferenciaPeso.direccion} respecto al peso publicado.
        </p>
      )}
      {lote.requiereFrio && (
        <label
          className="lote-campo"
          htmlFor={`receivedTemperature-${lote.id}`}
        >
          Temperatura recibida (°C)
          <input
            id={`receivedTemperature-${lote.id}`}
            step="0.01"
            type="number"
            value={temperaturaRecibida}
            onChange={(event) => setTemperaturaRecibida(event.target.value)}
          />
        </label>
      )}
      <button
        className="button button-primary"
        disabled={guardando}
        onClick={confirmar}
        type="button"
      >
        {guardando ? 'Confirmando…' : 'Completar recepción'}
      </button>
      <button
        className="button prototipo-button-secondary"
        disabled={guardando}
        onClick={() => setMostrarFormulario(false)}
        type="button"
      >
        Cancelar
      </button>
    </div>
  )
}

function DetalleLote({
  lote,
  reservarLote,
  confirmarRecepcionLote,
}) {
  const [reservado, setReservado] = useState(false)
  const [mostrarOpcionesMovilidad, setMostrarOpcionesMovilidad] = useState(false)
  const [mostrarDireccionEntrega, setMostrarDireccionEntrega] = useState(false)
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [requestError, setRequestError] = useState('')
  const [saving, setSaving] = useState(false)
  const [transportRequested, setTransportRequested] = useState(false)

  async function reservar(requestTransport) {
    setRequestError('')
    if (requestTransport && !deliveryAddress.trim()) {
      setRequestError('Ingresa la dirección de entrega para solicitar transporte.')
      return
    }

    setSaving(true)
    try {
      await reservarLote(lote.id, {
        request_transport: requestTransport,
        delivery_address: requestTransport ? deliveryAddress.trim() : null,
      })
      setReservado(true)
      setTransportRequested(requestTransport)
    } catch (error) {
      setRequestError(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="access-page section-padding prototipo-page">
      <header className="access-heading">
        <p className="eyebrow">Comedor</p>
        <h1>Detalle del lote</h1>
        <p>Revisa la información antes de aceptar la reserva.</p>
      </header>
      <NavegacionDetalle />
      {requestError && (
        <p className="form-error-summary" role="alert">
          {requestError}
        </p>
      )}
      <article className="lote-detalle-panel">
        {lote.imagen ? (
          <img alt={`Fotografía de ${lote.descripcion}`} src={lote.imagen} />
        ) : (
          <div aria-hidden="true" className="lote-imagen-vacia">
            Sin fotografía disponible
          </div>
        )}
        <div className="lote-detalle-contenido">
          <span className="lote-badge">{lote.categoria}</span>
          <h2>{lote.descripcion}</h2>
          <p className="lote-peso">{lote.pesoKg} kg</p>
          <dl className="lote-detalles lote-detalles-amplios">
            <div>
              <dt>Donante</dt>
              <dd>{lote.donante}</dd>
            </div>
            <div>
              <dt>Vencimiento</dt>
              <dd>{formatearVencimiento(lote.vencimiento)}</dd>
            </div>
            <div>
              <dt>Cadena de frío</dt>
              <dd>{lote.requiereFrio ? 'Requerida' : 'No requerida'}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>
                {{
                  DISPONIBLE: 'Disponible',
                  RESERVADO: 'Reservado',
                  COMPLETADO: 'Completado',
                }[lote.estado] || lote.estado}
              </dd>
            </div>
          </dl>
          {lote.estado === 'COMPLETADO' && (
            <p className="form-message" role="status">
              Recepción confirmada. El lote fue completado.
            </p>
          )}
          {lote.estado === 'RESERVADO' && lote.esReservaPropia &&
            (!lote.estadoTransporte || lote.estadoTransporte === 'ENTREGADA') && (
              <AccionConfirmarRecepcion
                lote={lote}
                onConfirmar={confirmarRecepcionLote}
              />
            )}
          {lote.estado === 'RESERVADO' && lote.esReservaPropia &&
            lote.estadoTransporte &&
            lote.estadoTransporte !== 'ENTREGADA' && (
              <p className="form-message" role="status">
                {estadoTransporteTexto(lote.estadoTransporte)}
              </p>
            )}
          {lote.estado === 'RESERVADO' && !lote.esReservaPropia && (
            <p className="form-message" role="status">
              Este lote está reservado por otro comedor.
            </p>
          )}
          {reservado && (
            <p className="form-message" role="status">
              {transportRequested
                ? 'Reserva confirmada y solicitud de transporte creada.'
                : 'Reserva confirmada.'}
            </p>
          )}
          {!reservado && lote.estado === 'DISPONIBLE' ? (
            mostrarOpcionesMovilidad ? (
              <div className="reserva-opciones">
                <p>¿Cómo recogerá el lote el comedor?</p>
                <button
                  className="button button-primary"
                  disabled={saving}
                  onClick={() => reservar(false)}
                  type="button"
                >
                  Usar movilidad propia
                </button>
                {!mostrarDireccionEntrega ? (
                  <button
                    className="button prototipo-button-secondary"
                    onClick={() => setMostrarDireccionEntrega(true)}
                    type="button"
                  >
                    Solicitar apoyo de transporte
                  </button>
                ) : (
                  <div>
                    <label className="lote-campo" htmlFor="deliveryAddress">
                      Dirección de entrega
                      <input
                        id="deliveryAddress"
                        onChange={(event) => setDeliveryAddress(event.target.value)}
                        value={deliveryAddress}
                      />
                    </label>
                    <button
                      className="button prototipo-button-secondary"
                      disabled={saving}
                      onClick={() => reservar(true)}
                      type="button"
                    >
                      {saving ? 'Reservando…' : 'Confirmar reserva y transporte'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                className="button button-primary"
                onClick={() => setMostrarOpcionesMovilidad(true)}
                type="button"
              >
                Aceptar y reservar lote
              </button>
            )
          ) : !reservado && lote.estado !== 'DISPONIBLE' ? (
            <p className="lote-reservado" role="status">
              Este lote ya está reservado y no está disponible para otra reserva.
            </p>
          ) : null}
          <Link className="back-link prototipo-back-link" to="/comedor/dashboard">
            Volver a los lotes disponibles
          </Link>
        </div>
      </article>
    </main>
  )
}

function TarjetaReserva({ lote, onConfirmar }) {
  const puedeConfirmar =
    lote.estado === 'RESERVADO' &&
    (!lote.estadoTransporte || lote.estadoTransporte === 'ENTREGADA')

  return (
    <article className="lote-card" key={lote.id}>
      <div className="lote-card-content">
        <div className="lote-card-heading">
          <span className="lote-badge">{lote.categoria}</span>
          <span className={`ruta-estado ruta-estado-${lote.estado.toLowerCase()}`}>
            {lote.estado === 'COMPLETADO' ? 'Completado' : 'Reservado'}
          </span>
        </div>
        <h3>{lote.descripcion}</h3>
        <p className="lote-peso">{lote.pesoKg} kg declarados</p>
        {lote.estado === 'COMPLETADO' ? (
          <p className="form-message" role="status">
            Recepción confirmada
            {lote.pesoRecibidoKg !== null &&
              lote.pesoRecibidoKg !== undefined &&
              `: ${lote.pesoRecibidoKg} kg recibidos`}.
          </p>
        ) : puedeConfirmar ? (
          <>
            <p className="form-message" role="status">
              {lote.estadoTransporte === 'ENTREGADA'
                ? 'El voluntario registró la entrega.'
                : 'Reserva con movilidad propia.'}
            </p>
            <AccionConfirmarRecepcion lote={lote} onConfirmar={onConfirmar} />
          </>
        ) : (
          <p className="form-message" role="status">
            {estadoTransporteTexto(lote.estadoTransporte)}
          </p>
        )}
        <Link
          className="back-link prototipo-back-link"
          to={`/comedor/lote/${lote.id}`}
        >
          Ver detalle del lote
        </Link>
      </div>
    </article>
  )
}

function ComedorDashboardPage() {
  const { id } = useParams()
  const { session } = useAuth()
  const [lotes, setLotes] = useState([])
  const [misReservas, setMisReservas] = useState([])
  const [loteDetalle, setLoteDetalle] = useState(null)
  const [requestState, setRequestState] = useState({
    key: '',
    loading: true,
    error: '',
  })
  const requestKey = id || 'lotes'
  const loading =
    requestState.key !== requestKey || requestState.loading
  const errorApi = requestState.key === requestKey ? requestState.error : ''

  useEffect(() => {
    let active = true
    const path = id ? `/lotes/${encodeURIComponent(id)}` : '/lotes'
    Promise.all([
      apiRequest(path, { token: session.token }),
      apiRequest('/lotes/mis-reservas', { token: session.token }),
    ])
      .then(([result, reservations]) => {
        if (!active) return
        const mappedReservations = reservations.map(mapComedorReserva)
        if (id) {
          const ownReservation = mappedReservations.find(
            (reservation) => reservation.id === result.id,
          )
          setLoteDetalle({
            ...mapLote(result),
            esReservaPropia: Boolean(ownReservation),
            estadoTransporte: ownReservation?.estadoTransporte ?? null,
          })
        } else {
          setLotes(result.map(mapLote))
          setMisReservas(mappedReservations)
        }
        setRequestState({ key: requestKey, loading: false, error: '' })
      })
      .catch((error) => {
        if (!active) return
        if (id) setLoteDetalle(null)
        else {
          setLotes([])
          setMisReservas([])
        }
        setRequestState({
          key: requestKey,
          loading: false,
          error: error.message,
        })
      })
    return () => {
      active = false
    }
  }, [id, requestKey, session.token])

  async function reservarLote(loteId, body) {
    const reservation = await apiRequest(
      `/lotes/${encodeURIComponent(loteId)}/reservas`,
      { method: 'POST', token: session.token, body },
    )
    setLoteDetalle((current) =>
      current
        ? {
            ...current,
            estado: 'RESERVADO',
            esReservaPropia: true,
            estadoTransporte: reservation.transport_request_id
              ? 'DISPONIBLE'
              : null,
          }
        : current,
    )
    return reservation
  }

  async function confirmarRecepcionLote(loteId, body) {
    const result = await apiRequest(
      `/lotes/${encodeURIComponent(loteId)}/confirmar-recepcion`,
      { method: 'POST', token: session.token, body },
    )
    setLoteDetalle((current) =>
      current
        ? {
            ...current,
            estado: result.status,
            pesoRecibidoKg: Number(result.received_weight_kg),
            temperaturaRecibidaC: result.received_temperature_c === null
              ? null
              : Number(result.received_temperature_c),
            confirmadoAt: result.confirmed_at,
          }
        : current,
    )
    setMisReservas((current) =>
      current.map((reservation) =>
        reservation.id === loteId
          ? {
              ...reservation,
              estado: result.status,
              pesoRecibidoKg: Number(result.received_weight_kg),
              temperaturaRecibidaC:
                result.received_temperature_c === null
                  ? null
                  : Number(result.received_temperature_c),
              confirmadoAt: result.confirmed_at,
            }
          : reservation,
      ),
    )
    return result
  }

  if (id) {
    if (loading) {
      return <main className="access-page section-padding"><p role="status">Cargando lote…</p></main>
    }
    if (errorApi || !loteDetalle) {
      return (
        <main className="access-page section-padding prototipo-page">
          <section className="login-panel">
            <p className="eyebrow">No se pudo cargar el lote</p>
            <h1>{errorApi || 'Esta publicación no está disponible.'}</h1>
            <Link className="button button-primary" to="/comedor/dashboard">
              Volver al listado
            </Link>
          </section>
        </main>
      )
    }
    return (
      <DetalleLote
        lote={loteDetalle}
        reservarLote={reservarLote}
        confirmarRecepcionLote={confirmarRecepcionLote}
      />
    )
  }

  return (
    <main className="access-page section-padding prototipo-page">
      <header className="access-heading">
        <p className="eyebrow">Comedor</p>
        <h1>Panel del comedor</h1>
        <p>Consulta lotes disponibles y da seguimiento a tus reservas.</p>
      </header>
      {errorApi && (
        <p className="form-error-summary" role="alert">
          {errorApi}
        </p>
      )}
      {loading ? (
        <p role="status">Cargando lotes y reservas…</p>
      ) : (
        <>
          <section
            aria-labelledby="available-lots-heading"
            className="comedor-lotes-section"
          >
            <h2 id="available-lots-heading">Lotes disponibles</h2>
            {lotes.length ? (
              <div aria-label="Lotes de alimentos disponibles" className="lotes-grid">
                {lotes.map((lote) => (
            <article className="lote-card" key={lote.id}>
              {lote.imagen ? (
                <img alt={`Fotografía de ${lote.descripcion}`} src={lote.imagen} />
              ) : (
                <div aria-hidden="true" className="lote-imagen-vacia">
                  {lote.categoria}
                </div>
              )}
              <div className="lote-card-content">
                <div className="lote-card-heading">
                  <span className="lote-badge">{lote.categoria}</span>
                </div>
                <h2>{lote.descripcion}</h2>
                <p className="lote-peso">{lote.pesoKg} kg</p>
                <dl className="lote-detalles">
                  <div>
                    <dt>Vence</dt>
                    <dd>{formatearVencimiento(lote.vencimiento)}</dd>
                  </div>
                  <div>
                    <dt>Cadena de frío</dt>
                    <dd>{lote.requiereFrio ? 'Requerida' : 'No requerida'}</dd>
                  </div>
                  <div>
                    <dt>Donante</dt>
                    <dd>{lote.donante}</dd>
                  </div>
                </dl>
                <Link className="button button-primary lote-ver-detalle" to={`/comedor/lote/${lote.id}`}>
                  Ver detalle y reservar
                </Link>
              </div>
            </article>
                ))}
              </div>
            ) : (
              <p className="prototipo-empty" role="status">
                {misReservas.length
                  ? 'No hay otros lotes disponibles en este momento.'
                  : 'No hay lotes disponibles en este momento.'}
              </p>
            )}
          </section>
          <section
            aria-labelledby="my-reservations-heading"
            className="comedor-lotes-section"
          >
            <h2 id="my-reservations-heading">Mis reservas</h2>
            {misReservas.length ? (
              <div aria-label="Mis reservas" className="lotes-grid">
                {misReservas.map((lote) => (
                  <TarjetaReserva
                    key={lote.id}
                    lote={lote}
                    onConfirmar={confirmarRecepcionLote}
                  />
                ))}
              </div>
            ) : (
              <p className="prototipo-empty" role="status">
                Aún no tienes reservas.
              </p>
            )}
          </section>
        </>
      )}
    </main>
  )
}

export default ComedorDashboardPage

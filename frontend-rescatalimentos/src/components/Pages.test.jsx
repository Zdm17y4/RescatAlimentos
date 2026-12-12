import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import Header from './Header.jsx'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiError, apiRequest } from '../api/client.js'
import { AuthContext } from '../context/authContext.js'
import AdminDashboardPage from './AdminDashboardPage.jsx'
import ComedorDashboardPage from './ComedorDashboardPage.jsx'
import LogisticaDashboardPage from './LogisticaDashboardPage.jsx'
import {
  LoginPage,
  RegistrationPage,
  RegistrationSelectionPage,
} from './PublicAccessPages.jsx'
import PublicarLotePage from './PublicarLotePage.jsx'

vi.mock('../api/client.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, apiRequest: vi.fn() }
})

const session = { token: 'test-token', role: 'DONANTE' }

function renderWithAuth(children, { entry = '/', auth = {} } = {}) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthContext.Provider
        value={{
          session,
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
          routesByRole: {},
          ...auth,
        }}
      >
        {children}
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

function renderPublicRoutes({ entry, auth }) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthContext.Provider value={auth}>
        <Routes>
          <Route path="/registro" element={<RegistrationSelectionPage />} />
          <Route path="/registro/:role" element={<RegistrationPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/donante/publicar-lote" element={<p>Panel de donante</p>} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

function renderComedor(entry = '/comedor/dashboard') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthContext.Provider value={{ session }}>
        <Routes>
          <Route path="/comedor/dashboard" element={<ComedorDashboardPage />} />
          <Route path="/comedor/lote/:id" element={<ComedorDashboardPage />} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

function createLot(overrides = {}) {
  return {
    id: 'lot-1',
    donor_id: 'donor-1',
    category: 'Frescos',
    description: 'Verduras de estación',
    weight_kg: '12.5',
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    requires_cold_chain: false,
    pickup_address: 'Mercado Central',
    image_url: null,
    status: 'DISPONIBLE',
    created_at: new Date().toISOString(),
    ...overrides,
  }
}

function createReservation(lot, transportStatus = null) {
  return { lote: lot, transport_status: transportStatus }
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('registro e inicio de sesión', () => {
  it('presenta los perfiles disponibles y registra una cuenta', async () => {
    const register = vi.fn().mockResolvedValue({})
    renderPublicRoutes({
      entry: '/registro',
      auth: { session: null, login: vi.fn(), register },
    })

    expect(screen.getByRole('heading', { name: '¿Cómo quieres participar?' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Registrarme como donante' }))

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'donante@example.test' },
    })
    fireEvent.change(screen.getByLabelText('Dirección de la sede'), {
      target: { value: '  Mercado  ' },
    })
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'clave-segura-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await screen.findByRole('status')
    expect(register).toHaveBeenCalledWith({
      email: 'donante@example.test',
      password: 'clave-segura-123',
      role: 'DONANTE',
      address: 'Mercado',
    })
  })

  it('muestra errores de registro y redirige un perfil no reconocido', async () => {
    const register = vi.fn().mockRejectedValue(new Error('Correo duplicado'))
    renderPublicRoutes({
      entry: '/registro/donante',
      auth: { session: null, login: vi.fn(), register },
    })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'donante@example.test' },
    })
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'clave-segura-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await screen.findByRole('alert')

    cleanup()
    renderPublicRoutes({
      entry: '/registro/no-valido',
      auth: { session: null, login: vi.fn(), register },
    })
    await screen.findByRole('heading', { name: '¿Cómo quieres participar?' })
  })

  it('inicia sesión y muestra errores de credenciales', async () => {
    const login = vi.fn().mockResolvedValue({ role: 'DONANTE' })
    renderPublicRoutes({
      entry: '/login',
      auth: { session: null, login, register: vi.fn() },
    })

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'donante@example.test' },
    })
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'clave-segura-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    await screen.findByText('Panel de donante')
    expect(login).toHaveBeenCalledWith({
      email: 'donante@example.test',
      password: 'clave-segura-123',
    })

    cleanup()
    const rejectedLogin = vi.fn().mockRejectedValue(new Error('Acceso denegado'))
    renderPublicRoutes({
      entry: '/login',
      auth: { session: null, login: rejectedLogin, register: vi.fn() },
    })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'donante@example.test' },
    })
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'clave-segura-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await screen.findByRole('alert')
  })
})

describe('publicación de lotes', () => {
  it('valida campos requeridos antes de enviar', () => {
    vi.mocked(apiRequest).mockResolvedValue([])
    renderWithAuth(<PublicarLotePage />)

    fireEvent.click(screen.getByRole('button', { name: 'Publicar lote' }))

    expect(screen.getByText('Selecciona una categoría.')).toBeTruthy()
    expect(screen.getByText('Ingresa un peso mayor que 0 kg.')).toBeTruthy()
    expect(
      screen.getByText('Revisa los campos indicados antes de publicar el lote.'),
    ).toBeTruthy()
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith(
      '/lotes/mis-publicaciones',
      expect.objectContaining({ token: session.token }),
    )
  })

  it('rechaza vencimientos pasados', () => {
    vi.mocked(apiRequest).mockResolvedValue([])
    renderWithAuth(<PublicarLotePage />)

    fireEvent.change(screen.getByLabelText('Fecha y hora de vencimiento'), {
      target: {
        value: new Date(Date.now() - 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 16),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar lote' }))

    expect(
      screen.getByText('El vencimiento debe ser posterior al momento de publicación.'),
    ).toBeTruthy()
    expect(apiRequest).toHaveBeenCalledTimes(1)
  })

  it('publica un lote válido y muestra el resultado del backend', async () => {
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(createLot())
    renderWithAuth(<PublicarLotePage />)

    fireEvent.change(screen.getByLabelText('Categoría'), {
      target: { value: 'Frescos' },
    })
    fireEvent.change(screen.getByLabelText('Nombre o descripción breve'), {
      target: { value: 'Verduras frescas' },
    })
    fireEvent.change(screen.getByLabelText('Peso (kg)'), {
      target: { value: '12.5' },
    })
    fireEvent.change(screen.getByLabelText('Fecha y hora de vencimiento'), {
      target: {
        value: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 16),
      },
    })
    fireEvent.change(screen.getByLabelText('Dirección de recojo'), {
      target: { value: 'Mercado Central' },
    })
    fireEvent.change(
      screen.getByLabelText('URL de fotografía (opcional si subes un archivo)'),
      {
      target: { value: 'https://example.test/lot.jpg' },
      },
    )
    fireEvent.click(screen.getByLabelText('Este lote requiere cadena de frío'))
    fireEvent.click(screen.getByRole('button', { name: 'Publicar lote' }))

    await screen.findByText(/Lote publicado correctamente/i)
    expect(apiRequest).toHaveBeenCalledWith(
      '/lotes',
      expect.objectContaining({
        method: 'POST',
        token: session.token,
        body: expect.objectContaining({
          category: 'Frescos',
          description: 'Verduras frescas',
          weight_kg: 12.5,
          requires_cold_chain: true,
          pickup_address: 'Mercado Central',
          image_url: 'https://example.test/lot.jpg',
        }),
      }),
    )
  })

  it('sube una imagen permitida junto con la publicación', async () => {
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:imagen'),
      revokeObjectURL: vi.fn(),
    })
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(createLot({ image_url: '/uploads/image.png' }))
    renderWithAuth(<PublicarLotePage />)

    fireEvent.change(screen.getByLabelText('Categoría'), {
      target: { value: 'Frescos' },
    })
    fireEvent.change(screen.getByLabelText('Nombre o descripción breve'), {
      target: { value: 'Verduras frescas' },
    })
    fireEvent.change(screen.getByLabelText('Peso (kg)'), {
      target: { value: '12.5' },
    })
    fireEvent.change(screen.getByLabelText('Fecha y hora de vencimiento'), {
      target: {
        value: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 16),
      },
    })
    fireEvent.change(screen.getByLabelText('Dirección de recojo'), {
      target: { value: 'Mercado Central' },
    })
    const image = new File(['imagen'], 'alimentos.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText(/O sube una fotografía/), {
      target: { files: [image] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar lote' }))

    await screen.findByText(/Lote publicado correctamente/i)
    const [path, options] = vi.mocked(apiRequest).mock.calls[1]
    expect(path).toBe('/lotes/imagen')
    expect(options.body).toBeInstanceOf(FormData)
    expect(options.body.get('image_file')).toBe(image)
    expect(options.body.get('pickup_address')).toBe('Mercado Central')
  })

  it('elimina sus lotes disponibles y conserva los reservados o completados', async () => {
    const availableLot = createLot()
    const reservedLot = createLot({
      id: 'lot-reserved',
      description: 'Lote reservado',
      status: 'RESERVADO',
    })
    const completedLot = createLot({
      id: 'lot-completed',
      description: 'Lote completado',
      status: 'COMPLETADO',
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([availableLot, reservedLot, completedLot])
      .mockResolvedValueOnce(null)
    renderWithAuth(<PublicarLotePage />)

    await screen.findByText('Lote completado')
    const availableCard = screen.getByRole('heading', {
      name: 'Verduras de estación',
    }).closest('article')
    const reservedCard = screen.getByRole('heading', {
      name: 'Lote reservado',
    }).closest('article')
    const completedCard = screen.getByRole('heading', {
      name: 'Lote completado',
    }).closest('article')

    fireEvent.click(
      within(availableCard).getByRole('button', {
        name: 'Eliminar publicación',
      }),
    )

    await screen.findByText('La publicación fue eliminada.')
    expect(within(reservedCard).queryByRole('button')).toBeNull()
    expect(within(completedCard).queryByRole('button')).toBeNull()
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/lotes/lot-1',
      expect.objectContaining({
        method: 'DELETE',
        token: session.token,
      }),
    )
  })
})

describe('operaciones de comedor', () => {
  it('consulta lotes, abre el detalle y reserva con movilidad propia', async () => {
    const lot = createLot()
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([lot])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(lot)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ id: 'reservation-1' })
    renderComedor()

    await screen.findByText('Verduras de estación')
    expect(
      screen.queryByRole('link', { name: 'Ver lotes disponibles' }),
    ).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Ver detalle y reservar' }))
    await screen.findByRole('heading', { name: 'Detalle del lote' })
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar y reservar lote' }))
    fireEvent.click(screen.getByRole('button', { name: 'Usar movilidad propia' }))

    await screen.findByText('Reserva confirmada.')
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/lotes/lot-1/reservas',
      expect.objectContaining({
        method: 'POST',
        body: { request_transport: false, delivery_address: null },
      }),
    )
  })

  it('requiere dirección al pedir transporte y muestra lotes vacíos', async () => {
    const lot = createLot()
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(lot)
      .mockResolvedValueOnce([])
    const { unmount } = renderComedor()
    await screen.findByText('No hay lotes disponibles en este momento.')
    unmount()

    renderComedor('/comedor/lote/lot-1')
    await screen.findByRole('heading', { name: 'Detalle del lote' })
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar y reservar lote' }))
    fireEvent.click(screen.getByRole('button', { name: 'Solicitar apoyo de transporte' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirmar reserva y transporte' }),
    )
    expect(
      screen.getByText('Ingresa la dirección de entrega para solicitar transporte.'),
    ).toBeTruthy()
  })

  it('solicita transporte con la dirección y muestra conflictos de reserva', async () => {
    const lot = createLot()
    vi.mocked(apiRequest)
      .mockResolvedValueOnce(lot)
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(
        new ApiError('Este lote ya fue reservado.', 409),
      )
    renderComedor('/comedor/lote/lot-1')

    await screen.findByRole('heading', { name: 'Detalle del lote' })
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar y reservar lote' }))
    fireEvent.click(screen.getByRole('button', { name: 'Solicitar apoyo de transporte' }))
    fireEvent.change(screen.getByLabelText('Dirección de entrega'), {
      target: { value: '  Comedor Central  ' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirmar reserva y transporte' }),
    )

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Este lote ya fue reservado.',
    )
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/lotes/lot-1/reservas',
      expect.objectContaining({
        method: 'POST',
        token: session.token,
        body: {
          request_transport: true,
          delivery_address: 'Comedor Central',
        },
      }),
    )
  })

  it('permite confirmar la recepción solo con datos válidos', async () => {
    const lot = createLot({
      status: 'RESERVADO',
      requires_cold_chain: true,
    })
    vi.mocked(apiRequest)
      .mockResolvedValueOnce(lot)
      .mockResolvedValueOnce([createReservation(lot)])
      .mockResolvedValueOnce({
        ...lot,
        status: 'COMPLETADO',
        received_weight_kg: '11.25',
        received_temperature_c: '4.5',
      })
    renderComedor('/comedor/lote/lot-1')

    await screen.findByRole('heading', { name: 'Detalle del lote' })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recepción' }))
    fireEvent.change(screen.getByLabelText('Peso recibido (kg)'), {
      target: { value: '11.25' },
    })
    expect(
      screen.getByRole('img', { name: 'Alerta por diferencia alta' }),
    ).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Temperatura recibida (°C)'), {
      target: { value: '4.5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Completar recepción' }))

    await screen.findByText('Recepción confirmada. El lote fue completado.')
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/lotes/lot-1/confirmar-recepcion',
      expect.objectContaining({
        method: 'POST',
        token: session.token,
        body: {
          received_weight_kg: 11.25,
          received_temperature_c: 4.5,
        },
      }),
    )
  })

  it('muestra el porcentaje de diferencia y alerta desde el 10 por ciento', async () => {
    const lot = createLot({
      status: 'RESERVADO',
      weight_kg: '50',
    })
    vi.mocked(apiRequest)
      .mockResolvedValueOnce(lot)
      .mockResolvedValueOnce([createReservation(lot)])
    renderComedor('/comedor/lote/lot-1')

    await screen.findByRole('heading', { name: 'Detalle del lote' })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recepción' }))
    expect(screen.getByText('Peso publicado: 50 kg')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Peso recibido (kg)'), {
      target: { value: '47' },
    })
    expect(
      screen.getByText('Diferencia: 6.0% menos respecto al peso publicado.'),
    ).toBeTruthy()
    expect(
      screen.queryByRole('img', { name: 'Alerta por diferencia alta' }),
    ).toBeNull()

    fireEvent.change(screen.getByLabelText('Peso recibido (kg)'), {
      target: { value: '45' },
    })
    expect(
      screen.getByText('Diferencia: 10.0% menos respecto al peso publicado.'),
    ).toBeTruthy()
    expect(
      screen.getByRole('img', { name: 'Alerta por diferencia alta' }),
    ).toBeTruthy()
  })

  it('mantiene las reservas propias en el dashboard y permite confirmarlas', async () => {
    const lot = createLot({
      status: 'RESERVADO',
      requires_cold_chain: false,
    })
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([createReservation(lot)])
      .mockResolvedValueOnce({
        ...lot,
        status: 'COMPLETADO',
        received_weight_kg: '10.5',
      })
    renderComedor()

    await screen.findByRole('heading', { name: 'Mis reservas' })
    expect(screen.getByText('Verduras de estación')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recepción' }))
    fireEvent.change(screen.getByLabelText('Peso recibido (kg)'), {
      target: { value: '10.5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Completar recepción' }))

    await screen.findByText('Recepción confirmada: 10.5 kg recibidos.')
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/lotes/lot-1/confirmar-recepcion',
      expect.objectContaining({
        method: 'POST',
        token: session.token,
        body: {
          received_weight_kg: 10.5,
          received_temperature_c: null,
        },
      }),
    )
  })

  it('espera a que se entregue el transporte antes de mostrar la confirmación', async () => {
    const lot = createLot({ status: 'RESERVADO' })
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([createReservation(lot, 'ASIGNADA')])
    renderComedor()

    await screen.findByText('Transporte asignado; pendiente de recojo.')
    expect(
      screen.queryByRole('button', { name: 'Confirmar recepción' }),
    ).toBeNull()
  })
})

describe('paneles de operaciones', () => {
  const operationalReport = {
    completed_lots: 2,
    declared_weight_kg: '20.50',
    received_weight_kg: '18.75',
    average_confirmation_minutes: '90.00',
  }

  it('aprueba una cuenta pendiente desde administración', async () => {
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([
        {
          id: 'user-1',
          email: 'comedor@example.test',
          role: 'COMEDOR',
          account_status: 'PENDIENTE',
          address: null,
        },
      ])
      .mockResolvedValueOnce(operationalReport)
      .mockResolvedValueOnce({ id: 'user-1' })
    renderWithAuth(<AdminDashboardPage />)

    await screen.findByText('comedor@example.test')
    await screen.findByText('Reportes operativos')
    const declaredMetric = screen
      .getByText('Kilogramos declarados')
      .closest('article')
    const receivedMetric = screen
      .getByText('Kilogramos recibidos')
      .closest('article')
    expect(declaredMetric.textContent).toContain('20.5 kg')
    expect(receivedMetric.textContent).toContain('18.75 kg')
    expect(screen.getByText('90 min')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }))
    await waitFor(() => {
      expect(screen.getByText('No hay cuentas pendientes de revisión.')).toBeTruthy()
    })
  })

  it('rechaza una cuenta con motivo obligatorio y conserva la solicitud si hay conflicto', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('  Dirección inválida  ')
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([
        {
          id: 'user-1',
          email: 'comedor@example.test',
          role: 'COMEDOR',
          account_status: 'PENDIENTE',
          address: null,
        },
      ])
      .mockResolvedValueOnce(operationalReport)
      .mockRejectedValueOnce(
        new ApiError('La cuenta ya fue procesada.', 409),
      )
    renderWithAuth(<AdminDashboardPage />)

    await screen.findByText('comedor@example.test')
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'La cuenta ya fue procesada.',
    )
    expect(screen.getByText('comedor@example.test')).toBeTruthy()
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/admin/usuarios/user-1/rechazar',
      expect.objectContaining({
        method: 'POST',
        token: session.token,
        body: { reason: 'Dirección inválida' },
      }),
    )
  })

  it('acepta una solicitud logística y refleja el estado asignado', async () => {
    const request = {
      id: 'transport-1',
      lot_id: 'lot-1',
      category: 'Frescos',
      description: 'Verduras',
      weight_kg: '5',
      requires_cold_chain: true,
      pickup_address: 'Mercado',
      delivery_address: 'Comedor',
      status: 'DISPONIBLE',
    }
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([request])
      .mockResolvedValueOnce({ ...request, status: 'ASIGNADA' })
    renderWithAuth(<LogisticaDashboardPage />)

    await screen.findByText('Verduras')
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar ruta' }))
    await screen.findByRole('button', { name: 'Marcar recogida' })
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/transporte/solicitudes/transport-1/aceptacion',
      expect.objectContaining({ method: 'POST', token: session.token }),
    )
  })

  describe('indicador de sesión del encabezado', () => {
    it('muestra el estado de autenticación actual', () => {
      const { rerender } = render(
        <Header sesionActiva={false} onAuth={vi.fn()} onLogout={vi.fn()} />,
      )
      expect(screen.getByText('Sin iniciar sesión')).toBeTruthy()

      rerender(
        <Header sesionActiva onAuth={vi.fn()} onLogout={vi.fn()} />,
      )
      expect(screen.getByText('Sesión iniciada')).toBeTruthy()
    })
  })

  it('permite recoger y entregar una ruta asignada en secuencia', async () => {
    const assignedRequest = {
      id: 'transport-1',
      lot_id: 'lot-1',
      category: 'Frescos',
      description: 'Verduras',
      weight_kg: '5',
      requires_cold_chain: false,
      pickup_address: 'Mercado',
      delivery_address: 'Comedor',
      status: 'ASIGNADA',
    }
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([assignedRequest])
      .mockResolvedValueOnce({ ...assignedRequest, status: 'RECOGIDA' })
      .mockResolvedValueOnce({ ...assignedRequest, status: 'ENTREGADA' })
    renderWithAuth(<LogisticaDashboardPage />)

    await screen.findByText('Verduras')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar recogida' }))
    await screen.findByRole('button', { name: 'Marcar entrega' })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar entrega' }))
    await screen.findByText('Entrega registrada.')

    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      '/transporte/solicitudes/transport-1/recoger',
      expect.objectContaining({ method: 'POST', token: session.token }),
    )
    expect(apiRequest).toHaveBeenNthCalledWith(
      3,
      '/transporte/solicitudes/transport-1/entregar',
      expect.objectContaining({ method: 'POST', token: session.token }),
    )
  })

  it('permite corregir una entrega propia y volver a marcarla', async () => {
    const request = {
      id: 'transport-1',
      lot_id: 'lot-1',
      category: 'Frescos',
      description: 'Verduras',
      weight_kg: '5',
      requires_cold_chain: false,
      pickup_address: 'Mercado',
      delivery_address: 'Comedor',
      driver_id: 'driver-1',
      status: 'ENTREGADA',
      lot_status: 'RESERVADO',
    }
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([request])
      .mockResolvedValueOnce({
        ...request,
        status: 'RECOGIDA',
        delivered_at: null,
      })
    renderWithAuth(<LogisticaDashboardPage />, {
      auth: { session: { ...session, userId: 'driver-1' } },
    })

    await screen.findByRole('button', { name: 'Corregir entrega' })
    fireEvent.click(screen.getByRole('button', { name: 'Corregir entrega' }))

    await screen.findByRole('button', { name: 'Marcar entrega' })
    expect(screen.getByText(
      'Entrega corregida. Marca nuevamente la entrega cuando corresponda.',
    )).toBeTruthy()
    expect(window.confirm).toHaveBeenCalledOnce()
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/transporte/solicitudes/transport-1/corregir-entrega',
      expect.objectContaining({ method: 'POST', token: session.token }),
    )
  })

  it('no envía la corrección si el voluntario cancela la confirmación', async () => {
    const request = {
      id: 'transport-1',
      lot_id: 'lot-1',
      category: 'Frescos',
      description: 'Verduras',
      weight_kg: '5',
      requires_cold_chain: false,
      pickup_address: 'Mercado',
      delivery_address: 'Comedor',
      driver_id: 'driver-1',
      status: 'ENTREGADA',
      lot_status: 'RESERVADO',
    }
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    vi.mocked(apiRequest).mockResolvedValueOnce([request])
    renderWithAuth(<LogisticaDashboardPage />, {
      auth: { session: { ...session, userId: 'driver-1' } },
    })

    await screen.findByRole('button', { name: 'Corregir entrega' })
    fireEvent.click(screen.getByRole('button', { name: 'Corregir entrega' }))

    expect(window.confirm).toHaveBeenCalledOnce()
    expect(apiRequest).toHaveBeenCalledOnce()
    expect(screen.getByText('Entrega registrada.')).toBeTruthy()
  })

  it('oculta la corrección cuando el comedor ya confirmó la recepción', async () => {
    const request = {
      id: 'transport-1',
      lot_id: 'lot-1',
      category: 'Frescos',
      description: 'Verduras',
      weight_kg: '5',
      requires_cold_chain: false,
      pickup_address: 'Mercado',
      delivery_address: 'Comedor',
      driver_id: 'driver-1',
      status: 'ENTREGADA',
      lot_status: 'COMPLETADO',
    }
    vi.mocked(apiRequest).mockResolvedValueOnce([request])
    renderWithAuth(<LogisticaDashboardPage />, {
      auth: { session: { ...session, userId: 'driver-1' } },
    })

    await screen.findByText('Recepción confirmada por el comedor.')

    expect(
      screen.queryByRole('button', { name: 'Corregir entrega' }),
    ).toBeNull()
  })

  it('actualiza el dashboard cuando la recepción se confirma en otra sesión', async () => {
    const request = {
      id: 'transport-1',
      lot_id: 'lot-1',
      category: 'Frescos',
      description: 'Verduras',
      weight_kg: '5',
      requires_cold_chain: false,
      pickup_address: 'Mercado',
      delivery_address: 'Comedor',
      driver_id: 'driver-1',
      status: 'ENTREGADA',
      lot_status: 'RESERVADO',
    }
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([request])
      .mockResolvedValueOnce([{ ...request, lot_status: 'COMPLETADO' }])
    renderWithAuth(<LogisticaDashboardPage />, {
      auth: { session: { ...session, userId: 'driver-1' } },
    })

    await screen.findByRole('button', { name: 'Corregir entrega' })
    window.dispatchEvent(new Event('focus'))

    await screen.findByText('Recepción confirmada por el comedor.')
    expect(
      screen.queryByRole('button', { name: 'Corregir entrega' }),
    ).toBeNull()
    expect(apiRequest).toHaveBeenCalledTimes(2)
  })

  it('muestra el conflicto al intentar aceptar una ruta ya asignada', async () => {
    const request = {
      id: 'transport-1',
      lot_id: 'lot-1',
      category: 'Frescos',
      description: 'Verduras',
      weight_kg: '5',
      requires_cold_chain: false,
      pickup_address: 'Mercado',
      delivery_address: 'Comedor',
      status: 'DISPONIBLE',
    }
    vi.mocked(apiRequest)
      .mockResolvedValueOnce([request])
      .mockRejectedValueOnce(
        new ApiError('La solicitud ya fue asignada.', 409),
      )
    renderWithAuth(<LogisticaDashboardPage />)

    await screen.findByText('Verduras')
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar ruta' }))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'La solicitud ya fue asignada.',
    )
    expect(screen.getByRole('button', { name: 'Aceptar ruta' })).toBeTruthy()
  })
})

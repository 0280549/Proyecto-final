import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import { api } from '../api.js';
import { useNotify } from '../notify.jsx';
import { printBlob } from '../printPdf.js';
import { VisorEtiqueta } from '../components/Dialogs.jsx';

export default function GenerarEtiqueta() {
  const notify = useNotify();
  const [clientes, setClientes] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [clienteId, setClienteId] = useState('');
  const [pedidoNum, setPedidoNum] = useState('');
  const [caja, setCaja] = useState('');
  const [piezas, setPiezas] = useState('');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [cargandoPrev, setCargandoPrev] = useState(false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const urlActual = useRef(null);

  const pedido = pedidos.find((p) => p.numero === pedidoNum);

  const cargarClientes = useCallback(
    () => api.get('/catalogo/clientes').then(setClientes).catch((e) => notify(e.message, 'error')),
    [notify]
  );
  useEffect(() => {
    cargarClientes();
  }, [cargarClientes]);

  // RF-08: al elegir el cliente se filtran sus pedidos
  const cargarPedidos = useCallback(
    (cid) =>
      api
        .get(`/catalogo/pedidos?cliente_id=${cid}`)
        .then(setPedidos)
        .catch((e) => notify(e.message, 'error')),
    [notify]
  );

  const ponerPreview = (url) => {
    if (urlActual.current) URL.revokeObjectURL(urlActual.current);
    urlActual.current = url;
    setPreviewUrl(url);
  };
  useEffect(
    () => () => {
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
    },
    []
  );

  // RF-05 / RF-06: caja y piezas las calcula el servidor; la vista previa es el PDF real
  const cargarPreview = useCallback(async (numero) => {
    setCargandoPrev(true);
    setError('');
    try {
      const { blob, headers } = await api.blob(`/etiquetas/preview?pedido=${numero}`);
      setCaja(headers.get('X-Caja') || '');
      setPiezas(headers.get('X-Piezas') || '');
      ponerPreview(URL.createObjectURL(blob));
    } catch (e) {
      ponerPreview(null);
      setCaja('');
      setPiezas('');
      setError(e.message);
    } finally {
      setCargandoPrev(false);
    }
  }, []);

  const elegirCliente = (id) => {
    setClienteId(id);
    setPedidoNum('');
    setPedidos([]);
    ponerPreview(null);
    setCaja('');
    setPiezas('');
    setError('');
    cargarPedidos(id);
  };

  const elegirPedido = (n) => {
    setPedidoNum(n);
    cargarPreview(n);
  };

  // RF-07: guardar e imprimir con un solo botón
  const guardarEImprimir = async () => {
    setGuardando(true);
    setError('');
    try {
      const et = await api.post('/etiquetas', { pedido_numero: pedidoNum });
      const { blob } = await api.blob(`/etiquetas/${et.id}/pdf`);
      await printBlob(blob);
      notify(`Etiqueta guardada: pedido ${et.pedido_numero}, caja ${et.caja} (${et.piezas} piezas)`);

      // Preparar la siguiente caja; si el pedido ya se completó, se limpia la selección
      const lista = await api.get(`/catalogo/pedidos?cliente_id=${clienteId}`);
      setPedidos(lista);
      cargarClientes();
      if (lista.some((p) => p.numero === pedidoNum)) {
        await cargarPreview(pedidoNum);
      } else {
        notify(`El pedido ${pedidoNum} ya tiene todas sus etiquetas (terminado)`, 'info');
        setPedidoNum('');
        ponerPreview(null);
        setCaja('');
        setPiezas('');
        if (!lista.length) setClienteId('');
      }
    } catch (e) {
      setError(e.message);
      // otro operador pudo ocupar la caja: refrescar lo que se muestra
      if (pedidoNum) cargarPreview(pedidoNum);
    } finally {
      setGuardando(false);
    }
  };

  const campo = { variant: 'standard', fullWidth: true, InputLabelProps: { shrink: true } };

  return (
    <Box sx={{ maxWidth: 680, mx: 'auto' }}>
      <Typography variant="h5" component="h2" sx={{ fontWeight: 500, mb: 3 }}>
        Genera etiqueta
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Llenar los datos de la etiqueta
      </Typography>

      <Box sx={{ display: 'grid', gap: 1.5 }}>
        <TextField {...campo} select label="Cliente" value={clienteId} onChange={(e) => elegirCliente(e.target.value)}>
          {clientes.map((c) => (
            <MenuItem key={c.id} value={c.id}>{c.nombre}</MenuItem>
          ))}
        </TextField>
        <TextField
          {...campo}
          select
          label="Pedido"
          value={pedidoNum}
          disabled={!clienteId}
          onChange={(e) => elegirPedido(e.target.value)}
        >
          {pedidos.map((p) => (
            <MenuItem key={p.numero} value={p.numero}>
              Pedido {p.numero} — {p.cantidad} piezas ({p.numero_cajas} cajas)
            </MenuItem>
          ))}
        </TextField>
        <TextField {...campo} label="Producto" value={pedido?.producto || ''} InputProps={{ readOnly: true }} />
        <TextField {...campo} label="Caja" value={caja} InputProps={{ readOnly: true }} />
        <TextField {...campo} label="Piezas" value={piezas} InputProps={{ readOnly: true }} />
      </Box>

      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}

      <Box sx={{ mt: 3, width: 430, height: 300, border: '1px dashed #bbb', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
        {cargandoPrev ? (
          <CircularProgress />
        ) : previewUrl ? (
          <VisorEtiqueta url={previewUrl} />
        ) : (
          <Typography color="text.secondary" variant="body2" sx={{ px: 3, textAlign: 'center' }}>
            Elige cliente y pedido para ver la vista previa de la etiqueta
          </Typography>
        )}
      </Box>

      <Button
        sx={{ mt: 3 }}
        size="large"
        variant="contained"
        startIcon={guardando ? <CircularProgress size={18} color="inherit" /> : <PrintIcon />}
        disabled={!previewUrl || guardando || cargandoPrev}
        onClick={guardarEImprimir}
      >
        Guardar e imprimir
      </Button>
    </Box>
  );
}

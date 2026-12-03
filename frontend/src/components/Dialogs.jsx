import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../api.js';
import { useNotify } from '../notify.jsx';

export const ETIQUETA_W = 430;
export const ETIQUETA_H = 300;

/** Marco del PDF de la etiqueta (430 × 300 px, sin barras del visor). */
export function VisorEtiqueta({ url }) {
  return (
    <Box
      component="iframe"
      title="Vista previa de la etiqueta"
      src={`${url}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`}
      sx={{ width: ETIQUETA_W, height: ETIQUETA_H, border: 0, display: 'block' }}
    />
  );
}

export function ConfirmDialog({ open, titulo, texto, confirmar = 'Confirmar', peligro, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const aceptar = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose}>
      <DialogTitle>{titulo}</DialogTitle>
      <DialogContent>
        <DialogContentText>{texto}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button onClick={aceptar} disabled={busy} color={peligro ? 'error' : 'primary'} variant="contained">
          {confirmar}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Ver la etiqueta en PDF (RF-10, RF-18). */
export function VerEtiquetaDialog({ etiquetaId, onClose }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!etiquetaId) return undefined;
    let objUrl;
    let cancelado = false;
    setUrl(null);
    setError('');
    api
      .blob(`/etiquetas/${etiquetaId}/pdf`)
      .then(({ blob }) => {
        if (cancelado) return;
        objUrl = URL.createObjectURL(blob);
        setUrl(objUrl);
      })
      .catch((e) => !cancelado && setError(e.message));
    return () => {
      cancelado = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [etiquetaId]);

  return (
    <Dialog open={Boolean(etiquetaId)} onClose={onClose} maxWidth={false}>
      <DialogTitle>Etiqueta {etiquetaId}</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error">{error}</Alert>}
        {!url && !error && <CircularProgress />}
        {url && <VisorEtiqueta url={url} />}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Editar una etiqueta: solo cambia el pedido; el cliente y el producto cambian con él.
 * La caja y las piezas se reasignan en el servidor (siguiente caja libre del pedido nuevo).
 */
export function EditarEtiquetaDialog({ etiqueta, onClose, onSaved }) {
  const notify = useNotify();
  const [pedidos, setPedidos] = useState([]);
  const [pedido, setPedido] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!etiqueta) return;
    setPedido('');
    api.get('/catalogo/pedidos').then(setPedidos).catch((e) => notify(e.message, 'error'));
  }, [etiqueta, notify]);

  const elegido = pedidos.find((p) => p.numero === pedido);

  const guardar = async () => {
    setBusy(true);
    try {
      await api.patch(`/etiquetas/${etiqueta.id}`, { pedido_numero: pedido });
      notify('Etiqueta actualizada');
      onSaved();
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(etiqueta)} onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>Editar etiqueta {etiqueta?.id}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Actual: pedido {etiqueta?.pedido} · {etiqueta?.cliente} · {etiqueta?.producto} · caja {etiqueta?.caja}
        </Typography>
        <TextField select fullWidth label="Pedido nuevo" value={pedido} onChange={(e) => setPedido(e.target.value)} margin="dense">
          {pedidos
            .filter((p) => p.numero !== etiqueta?.pedido)
            .map((p) => (
              <MenuItem key={p.numero} value={p.numero}>
                Pedido {p.numero} — {p.cliente} ({p.producto})
              </MenuItem>
            ))}
        </TextField>
        {elegido && (
          <Alert severity="info" sx={{ mt: 2 }}>
            La etiqueta pasará a <b>{elegido.cliente}</b>, producto <b>{elegido.producto}</b>, y recibirá la siguiente caja libre de ese
            pedido (las piezas se recalculan).
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="contained" onClick={guardar} disabled={!pedido || busy}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}

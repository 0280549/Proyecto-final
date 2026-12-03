import { useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { api } from '../api.js';
import { useNotify } from '../notify.jsx';
import { ESTATUS, fechaHora } from '../format.js';
import DataTable from '../components/DataTable.jsx';
import { ConfirmDialog } from '../components/Dialogs.jsx';

const COLOR = { no_iniciada: 'default', progreso: 'warning', terminado: 'success' };

const COLUMNAS = [
  { key: 'numero', label: 'Pedido', type: 'number' },
  { key: 'cantidad', label: 'Cantidad', type: 'number' },
  { key: 'producto', label: 'Producto' },
  { key: 'cliente', label: 'Cliente' },
  { key: 'fecha', label: 'Fecha', type: 'date', render: (r) => fechaHora(r.fecha) },
  {
    key: 'estatus',
    label: 'Estatus',
    render: (r) => (
      <Chip
        size="small"
        color={COLOR[r.estatus]}
        variant={r.estatus === 'no_iniciada' ? 'filled' : 'outlined'}
        label={r.estatus === 'no_iniciada' ? ESTATUS.no_iniciada : `${ESTATUS[r.estatus]} · ${Number(r.porcentaje_avance)} %`}
      />
    ),
  },
  {
    key: 'avance',
    label: 'Avance',
    filterable: false,
    sortable: false,
    render: (r) => `${r.etiquetas_hechas} de ${r.numero_cajas} cajas`,
  },
];

function TablaMotivos({ titulo, filas, color }) {
  if (!filas.length) return null;
  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="subtitle2" color={color} sx={{ mb: 0.5 }}>
        {titulo} ({filas.length})
      </Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Fila</TableCell>
            <TableCell>id_pedido</TableCell>
            <TableCell>Motivo</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {filas.map((f, i) => (
            <TableRow key={i}>
              <TableCell>{f.fila}</TableCell>
              <TableCell>{f.id_pedido ?? '—'}</TableCell>
              <TableCell>{f.motivo}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

export default function Pedidos() {
  const notify = useNotify();
  const [recarga, setRecarga] = useState(0);
  const [importando, setImportando] = useState(false);
  const [resumen, setResumen] = useState(null);
  const [eliminar, setEliminar] = useState(null);
  const archivo = useRef(null);

  // RF-12 / RF-25: importar el CSV y mostrar el resumen (importados, omitidos y con error)
  const importar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportando(true);
    try {
      const form = new FormData();
      form.append('archivo', file);
      setResumen(await api.upload('/pedidos/importar', form));
      setRecarga((n) => n + 1);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setImportando(false);
    }
  };

  const confirmarEliminar = async () => {
    try {
      await api.delete(`/pedidos/${eliminar.numero}`);
      notify(`Pedido ${eliminar.numero} eliminado`);
      setEliminar(null);
      setRecarga((n) => n + 1);
    } catch (err) {
      notify(err.message, 'error');
      setEliminar(null);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
        <input ref={archivo} type="file" accept=".csv,text/csv" hidden onChange={importar} />
        <Button variant="contained" startIcon={<UploadFileIcon />} onClick={() => archivo.current.click()} disabled={importando}>
          {importando ? 'Importando…' : 'Importar pedidos (CSV)'}
        </Button>
      </Box>

      <DataTable
        endpoint="/pedidos"
        columns={COLUMNAS}
        refreshKey={recarga}
        defaultSort={{ key: 'numero', order: 'asc' }}
        vacio="No hay pedidos. Importa un archivo CSV para empezar"
        actions={(row) => {
          const puede = row.estatus === 'no_iniciada' && row.eliminable;
          return (
            <Tooltip title={puede ? 'Eliminar pedido' : 'Solo se eliminan pedidos no iniciados y sin etiquetas'}>
              <span>
                <IconButton color="error" disabled={!puede} onClick={() => setEliminar(row)}>
                  <DeleteIcon />
                </IconButton>
              </span>
            </Tooltip>
          );
        }}
      />

      <ConfirmDialog
        open={Boolean(eliminar)}
        titulo="Eliminar pedido"
        texto={`¿Eliminar el pedido ${eliminar?.numero} de ${eliminar?.cliente}? Esta acción no se puede deshacer.`}
        confirmar="Eliminar"
        peligro
        onClose={() => setEliminar(null)}
        onConfirm={confirmarEliminar}
      />

      <Dialog open={Boolean(resumen)} onClose={() => setResumen(null)} fullWidth maxWidth="md">
        <DialogTitle>Resumen de la importación</DialogTitle>
        <DialogContent>
          {resumen && (
            <>
              <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                <Chip color="success" label={`${resumen.importados} importados`} />
                <Chip color="warning" label={`${resumen.omitidos.length} omitidos`} />
                <Chip color="error" label={`${resumen.errores.length} con error`} />
                <Chip variant="outlined" label={`${resumen.total} filas leídas`} />
              </Box>
              {resumen.importados === 0 && !resumen.omitidos.length && !resumen.errores.length && (
                <Alert severity="info" sx={{ mt: 2 }}>El archivo no tiene filas de datos.</Alert>
              )}
              <TablaMotivos titulo="Omitidos (no se duplican)" filas={resumen.omitidos} color="warning.main" />
              <TablaMotivos titulo="Con error" filas={resumen.errores} color="error.main" />
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResumen(null)}>Cerrar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

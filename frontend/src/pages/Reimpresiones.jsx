import { useState } from 'react';
import { Box, Button, IconButton, Tooltip } from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import { api } from '../api.js';
import { useNotify } from '../notify.jsx';
import { printBlob } from '../printPdf.js';
import { fechaHora } from '../format.js';
import DataTable from '../components/DataTable.jsx';
import { ConfirmDialog, EditarEtiquetaDialog, VerEtiquetaDialog } from '../components/Dialogs.jsx';

const COLUMNAS = [
  { key: 'pedido', label: 'Pedido', type: 'number' },
  { key: 'cliente', label: 'Cliente' },
  { key: 'producto', label: 'Producto' },
  { key: 'caja', label: 'Caja', type: 'number' },
  { key: 'fecha', label: 'Fecha', type: 'date', render: (r) => fechaHora(r.fecha) },
];

export default function Reimpresiones() {
  const notify = useNotify();
  const [recarga, setRecarga] = useState(0);
  const [ver, setVer] = useState(null);
  const [editar, setEditar] = useState(null);
  const [eliminar, setEliminar] = useState(null);
  const [descargando, setDescargando] = useState(false);

  const refrescar = () => setRecarga((n) => n + 1);

  // RF-10 / RF-21: reimprimir deja registro en la bitácora y manda el PDF a imprimir
  const reimprimir = async (row) => {
    try {
      await api.post(`/etiquetas/${row.id}/reimprimir`);
      const { blob } = await api.blob(`/etiquetas/${row.id}/pdf`);
      await printBlob(blob);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const confirmarEliminar = async () => {
    try {
      await api.delete(`/etiquetas/${eliminar.id}`);
      notify(`Etiqueta ${eliminar.id} eliminada: la caja ${eliminar.caja} quedó libre`);
      setEliminar(null);
      refrescar();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  // RF-11
  const descargarReporte = async () => {
    setDescargando(true);
    try {
      await api.download('/reportes/turno', 'reporte-turno.xlsx');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setDescargando(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ color: 'text.secondary', maxWidth: 520 }}>
          Etiquetas que generaste en tu turno actual. Al cerrar sesión o iniciar de nuevo, el turno termina y esta lista empieza vacía.
        </Box>
        <Button variant="outlined" startIcon={<DownloadIcon />} onClick={descargarReporte} disabled={descargando}>
          Descargar reporte del turno
        </Button>
      </Box>

      <DataTable
        endpoint="/etiquetas"
        columns={COLUMNAS}
        refreshKey={recarga}
        defaultSort={{ key: 'fecha', order: 'desc' }}
        vacio="Aún no has generado etiquetas en este turno"
        actions={(row) => (
          <>
            <Tooltip title="Reimprimir"><IconButton onClick={() => reimprimir(row)}><PrintIcon /></IconButton></Tooltip>
            <Tooltip title="Ver"><IconButton onClick={() => setVer(row.id)}><VisibilityIcon /></IconButton></Tooltip>
            <Tooltip title="Editar pedido"><IconButton onClick={() => setEditar(row)}><EditIcon /></IconButton></Tooltip>
            <Tooltip title="Eliminar"><IconButton color="error" onClick={() => setEliminar(row)}><DeleteIcon /></IconButton></Tooltip>
          </>
        )}
      />

      <VerEtiquetaDialog etiquetaId={ver} onClose={() => setVer(null)} />
      <EditarEtiquetaDialog
        etiqueta={editar}
        onClose={() => setEditar(null)}
        onSaved={() => {
          setEditar(null);
          refrescar();
        }}
      />
      <ConfirmDialog
        open={Boolean(eliminar)}
        titulo="Eliminar etiqueta"
        texto={`¿Eliminar la etiqueta ${eliminar?.id} (pedido ${eliminar?.pedido}, caja ${eliminar?.caja})? Dejará de mostrarse y su número de caja quedará libre para la siguiente etiqueta del pedido.`}
        confirmar="Eliminar"
        peligro
        onClose={() => setEliminar(null)}
        onConfirm={confirmarEliminar}
      />
    </Box>
  );
}

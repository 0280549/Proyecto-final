import { useState } from 'react';
import { Box, Button, IconButton, Tooltip } from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EditIcon from '@mui/icons-material/Edit';
import DownloadIcon from '@mui/icons-material/Download';
import { api, qs } from '../api.js';
import { useNotify } from '../notify.jsx';
import { printBlob } from '../printPdf.js';
import { fechaHora } from '../format.js';
import DataTable from '../components/DataTable.jsx';
import { EditarEtiquetaDialog, VerEtiquetaDialog } from '../components/Dialogs.jsx';

const COLUMNAS = [
  { key: 'id', label: 'ID etiqueta', type: 'number' },
  { key: 'pedido', label: 'Pedido', type: 'number' },
  { key: 'cliente', label: 'Cliente' },
  { key: 'producto', label: 'Producto' },
  { key: 'caja', label: 'Caja', type: 'number' },
  { key: 'piezas', label: 'Piezas', type: 'number' },
  { key: 'fecha', label: 'Fecha', type: 'date', render: (r) => fechaHora(r.fecha) },
  { key: 'empleado', label: 'Empleado' },
];

export default function Etiquetas() {
  const notify = useNotify();
  const [recarga, setRecarga] = useState(0);
  const [consulta, setConsulta] = useState({});
  const [ver, setVer] = useState(null);
  const [editar, setEditar] = useState(null);
  const [exportando, setExportando] = useState(false);

  // RF-18 / RF-21: imprimir = reimprimir (queda en bitácora). El administrador no elimina.
  const imprimir = async (row) => {
    try {
      await api.post(`/etiquetas/${row.id}/reimprimir`);
      const { blob } = await api.blob(`/etiquetas/${row.id}/pdf`);
      await printBlob(blob);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  // RF-19: la lista en Excel respeta el filtro y el orden vigentes
  const exportar = async () => {
    setExportando(true);
    try {
      await api.download(`/etiquetas/export${qs(consulta)}`, 'etiquetas.xlsx');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setExportando(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
        <Button variant="outlined" startIcon={<DownloadIcon />} onClick={exportar} disabled={exportando}>
          Descargar lista en Excel
        </Button>
      </Box>
      <DataTable
        endpoint="/etiquetas"
        columns={COLUMNAS}
        refreshKey={recarga}
        onQuery={setConsulta}
        defaultSort={{ key: 'id', order: 'desc' }}
        vacio="No hay etiquetas registradas"
        actions={(row) => (
          <>
            <Tooltip title="Imprimir"><IconButton onClick={() => imprimir(row)}><PrintIcon /></IconButton></Tooltip>
            <Tooltip title="Ver"><IconButton onClick={() => setVer(row.id)}><VisibilityIcon /></IconButton></Tooltip>
            <Tooltip title="Editar pedido"><IconButton onClick={() => setEditar(row)}><EditIcon /></IconButton></Tooltip>
          </>
        )}
      />
      <VerEtiquetaDialog etiquetaId={ver} onClose={() => setVer(null)} />
      <EditarEtiquetaDialog
        etiqueta={editar}
        onClose={() => setEditar(null)}
        onSaved={() => {
          setEditar(null);
          setRecarga((n) => n + 1);
        }}
      />
    </Box>
  );
}

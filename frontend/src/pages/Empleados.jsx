import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  TextField,
  Tooltip,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import PersonIcon from '@mui/icons-material/Person';
import { api } from '../api.js';
import { useNotify } from '../notify.jsx';
import DataTable from '../components/DataTable.jsx';
import { ConfirmDialog } from '../components/Dialogs.jsx';

const COLUMNAS = [
  { key: 'numero_empleado', label: 'Número', type: 'number' },
  { key: 'nombre', label: 'Nombre' },
  { key: 'apellido', label: 'Apellido' },
  { key: 'turno', label: 'Turno' },
  { key: 'rol', label: 'Rol' },
  { key: 'google_email', label: 'Correo de Google', render: (r) => r.google_email || '—' },
  {
    key: 'activo',
    label: 'Activo',
    render: (r) => <Chip size="small" color={r.activo ? 'success' : 'default'} label={r.activo ? 'sí' : 'no'} />,
  },
];

const VACIO = { numero_empleado: '', nombre: '', apellido: '', turno: 'Matutino', rol: 'operador', google_email: '', password: '' };

function EmpleadoDialog({ empleado, abierto, onClose, onSaved }) {
  const notify = useNotify();
  const editando = Boolean(empleado?.id);
  const [f, setF] = useState(VACIO);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (abierto) setF(editando ? { ...VACIO, ...empleado, google_email: empleado.google_email || '', password: '' } : VACIO);
  }, [abierto, empleado, editando]);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const completo = f.numero_empleado && f.nombre.trim() && f.apellido.trim() && (editando || f.password.length >= 6);

  const guardar = async () => {
    setBusy(true);
    try {
      const body = {
        numero_empleado: f.numero_empleado,
        nombre: f.nombre,
        apellido: f.apellido,
        turno: f.turno,
        rol: f.rol,
        google_email: f.google_email,
      };
      if (f.password) body.password = f.password;
      if (editando) await api.patch(`/empleados/${empleado.id}`, body);
      else await api.post('/empleados', body);
      notify(editando ? 'Empleado actualizado' : 'Empleado agregado');
      onSaved();
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={abierto} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{editando ? 'Editar empleado' : 'Agregar empleado'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        <TextField label="Número de empleado" value={f.numero_empleado} onChange={set('numero_empleado')} inputProps={{ inputMode: 'numeric' }} required />
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          <TextField label="Nombre" value={f.nombre} onChange={set('nombre')} required />
          <TextField label="Apellido" value={f.apellido} onChange={set('apellido')} required />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          <TextField select label="Turno" value={f.turno} onChange={set('turno')}>
            {['Matutino', 'Vespertino', 'Nocturno'].map((t) => (
              <MenuItem key={t} value={t}>{t}</MenuItem>
            ))}
          </TextField>
          <TextField select label="Rol" value={f.rol} onChange={set('rol')}>
            <MenuItem value="operador">Operador</MenuItem>
            <MenuItem value="administrador">Administrador</MenuItem>
          </TextField>
        </Box>
        <TextField label="Correo de Google (opcional)" type="email" value={f.google_email} onChange={set('google_email')} />
        <TextField
          label={editando ? 'Nueva contraseña' : 'Contraseña'}
          type="password"
          value={f.password}
          onChange={set('password')}
          required={!editando}
          helperText={editando ? 'Déjala vacía para conservar la actual' : 'Mínimo 6 caracteres'}
          autoComplete="new-password"
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="contained" onClick={guardar} disabled={!completo || busy}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function Empleados() {
  const notify = useNotify();
  const [recarga, setRecarga] = useState(0);
  const [dialogo, setDialogo] = useState({ abierto: false, empleado: null });
  const [cambiar, setCambiar] = useState(null);

  const refrescar = () => setRecarga((n) => n + 1);

  // RF-16: desactivar no borra al empleado; conserva sus etiquetas e historial
  const confirmarCambio = async () => {
    try {
      await api.patch(`/empleados/${cambiar.id}`, { activo: !cambiar.activo });
      notify(cambiar.activo ? 'Empleado desactivado' : 'Empleado activado');
      refrescar();
    } catch (e) {
      notify(e.message, 'error');
    }
    setCambiar(null);
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogo({ abierto: true, empleado: null })}>
          Agregar empleado
        </Button>
      </Box>

      <DataTable
        endpoint="/empleados"
        columns={COLUMNAS}
        refreshKey={recarga}
        defaultSort={{ key: 'numero_empleado', order: 'asc' }}
        actions={(row) => (
          <>
            <Tooltip title="Editar">
              <IconButton onClick={() => setDialogo({ abierto: true, empleado: row })}><EditIcon /></IconButton>
            </Tooltip>
            <Tooltip title={row.activo ? 'Desactivar' : 'Activar'}>
              <IconButton color={row.activo ? 'error' : 'success'} onClick={() => setCambiar(row)}>
                {row.activo ? <PersonOffIcon /> : <PersonIcon />}
              </IconButton>
            </Tooltip>
          </>
        )}
      />

      <EmpleadoDialog
        abierto={dialogo.abierto}
        empleado={dialogo.empleado}
        onClose={() => setDialogo((d) => ({ ...d, abierto: false }))}
        onSaved={() => {
          setDialogo((d) => ({ ...d, abierto: false }));
          refrescar();
        }}
      />
      <ConfirmDialog
        open={Boolean(cambiar)}
        titulo={cambiar?.activo ? 'Desactivar empleado' : 'Activar empleado'}
        texto={
          cambiar?.activo
            ? `${cambiar?.nombre} ${cambiar?.apellido} ya no podrá iniciar sesión. Sus etiquetas y su historial se conservan.`
            : `${cambiar?.nombre} ${cambiar?.apellido} podrá iniciar sesión de nuevo.`
        }
        confirmar={cambiar?.activo ? 'Desactivar' : 'Activar'}
        peligro={cambiar?.activo}
        onClose={() => setCambiar(null)}
        onConfirm={confirmarCambio}
      />
    </Box>
  );
}

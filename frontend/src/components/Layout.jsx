import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AppBar,
  Box,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Toolbar,
  Typography,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import AccountBoxIcon from '@mui/icons-material/AccountBox';
import { useAuth } from '../auth.jsx';

const MENU = {
  operador: [
    { to: '/generar', texto: 'Generar etiqueta', titulo: 'GENERAR ETIQUETAS' },
    { to: '/reimpresiones', texto: 'Reimpresiones', titulo: 'REIMPRESIONES' },
  ],
  administrador: [
    { to: '/pedidos', texto: 'Pedidos', titulo: 'PEDIDOS' },
    { to: '/empleados', texto: 'Empleados', titulo: 'EMPLEADOS' },
    { to: '/etiquetas', texto: 'Etiquetas', titulo: 'ETIQUETAS' },
  ],
};

const ANCHO = 300;

export default function Layout() {
  const { usuario, logout } = useAuth();
  const { pathname } = useLocation();
  const [abierto, setAbierto] = useState(true);
  const items = MENU[usuario.rol];
  const titulo = items.find((i) => pathname.startsWith(i.to))?.titulo || '';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <AppBar position="static" elevation={2}>
        <Toolbar variant="dense" sx={{ minHeight: 56 }}>
          <IconButton color="inherit" edge="start" aria-label="Mostrar u ocultar menú" onClick={() => setAbierto((a) => !a)}>
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, textAlign: 'center', fontWeight: 400, mr: 5 }}>
            Empresa BIC control de etiquetas
          </Typography>
        </Toolbar>
      </AppBar>

      <Box sx={{ display: 'flex', flexGrow: 1 }}>
        {abierto && (
          <Box component="nav" sx={{ width: ANCHO, flexShrink: 0, borderRight: '1px solid #e0e0e0', display: 'flex', flexDirection: 'column' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 2 }}>
              <AccountBoxIcon sx={{ fontSize: 44, color: '#757575' }} />
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 400, lineHeight: 1.2 }}>
                  {usuario.nombre}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Usuario {usuario.rol === 'administrador' ? 'Administrador' : 'Operador'}
                </Typography>
              </Box>
            </Box>
            <Divider />
            <List disablePadding>
              {items.map((i) => (
                <Box key={i.to}>
                  <ListItemButton component={NavLink} to={i.to} sx={{ py: 2.2, '&.active': { bgcolor: 'action.selected' } }}>
                    <ListItemText primary={i.texto} />
                  </ListItemButton>
                  <Divider />
                </Box>
              ))}
            </List>
            <Box sx={{ flexGrow: 1 }} />
            <Divider />
            <ListItemButton onClick={logout} sx={{ py: 2 }}>
              <ListItemText primary="Cerrar sesión" primaryTypographyProps={{ color: 'primary' }} />
            </ListItemButton>
          </Box>
        )}

        <Box component="main" sx={{ flexGrow: 1, p: 4, minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary" sx={{ letterSpacing: 1, mb: 3 }}>
            {titulo}
          </Typography>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}

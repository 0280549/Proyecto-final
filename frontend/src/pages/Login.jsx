import { useState } from 'react';
import { Alert, Box, Button, Divider, Paper, TextField, Typography } from '@mui/material';
import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '../auth.jsx';
import { GOOGLE_CLIENT_ID } from '../config.js';

export default function Login() {
  const { login, loginGoogle, aviso } = useAuth();
  const [numero, setNumero] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const entrar = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const enviar = (e) => {
    e.preventDefault();
    entrar(() => login(numero.trim(), password));
  };

  return (
    <Box sx={{ minHeight: '100%', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', pt: '12vh', px: 2 }}>
      <Paper component="form" onSubmit={enviar} variant="outlined" sx={{ width: 720, maxWidth: '100%', borderColor: '#222', boxShadow: 3 }}>
        <Typography variant="h6" component="h1" sx={{ p: 2.5, fontWeight: 500 }}>
          Iniciar sesión a sistema de control de etiquetas
        </Typography>
        <Divider />
        <Box sx={{ p: 2.5, display: 'grid', gap: 2 }}>
          {aviso && <Alert severity="info">{aviso}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          <Box>
            <Typography sx={{ mb: 1 }}>Usuario</Typography>
            <TextField
              fullWidth
              autoFocus
              placeholder="ingresa el número de empleado"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              inputProps={{ inputMode: 'numeric', 'aria-label': 'Número de empleado' }}
            />
          </Box>
          <Box>
            <Typography sx={{ mb: 1 }}>Contraseña</Typography>
            <TextField
              fullWidth
              type="password"
              placeholder="ingresa la contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              inputProps={{ 'aria-label': 'Contraseña' }}
            />
          </Box>
        </Box>
        <Divider />
        <Box sx={{ p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
          {GOOGLE_CLIENT_ID ? (
            <GoogleLogin
              onSuccess={(r) => entrar(() => loginGoogle(r.credential))}
              onError={() => setError('No se pudo iniciar sesión con Google')}
              text="signin_with"
              locale="es"
            />
          ) : (
            <span />
          )}
          <Button type="submit" variant="contained" size="large" disabled={busy || !numero || !password}>
            Iniciar sesión
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}

import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { CssBaseline, ThemeProvider, createTheme } from '@mui/material';
import { GoogleOAuthProvider } from '@react-oauth/google';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { NotifyProvider } from './notify.jsx';
import { GOOGLE_CLIENT_ID } from './config.js';

const theme = createTheme({
  palette: { primary: { main: '#1976d2' } },
  typography: { fontFamily: "'Roboto', 'Helvetica', 'Arial', sans-serif" },
});

// GoogleOAuthProvider solo se monta si hay ID de cliente configurado
const Google = ({ children }) =>
  GOOGLE_CLIENT_ID ? <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>{children}</GoogleOAuthProvider> : children;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Google>
        <BrowserRouter>
          <NotifyProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </NotifyProvider>
        </BrowserRouter>
      </Google>
    </ThemeProvider>
  </React.StrictMode>
);

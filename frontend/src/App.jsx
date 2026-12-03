import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import GenerarEtiqueta from './pages/GenerarEtiqueta.jsx';
import Reimpresiones from './pages/Reimpresiones.jsx';
import Pedidos from './pages/Pedidos.jsx';
import Empleados from './pages/Empleados.jsx';
import Etiquetas from './pages/Etiquetas.jsx';

const inicioDe = (rol) => (rol === 'administrador' ? '/pedidos' : '/generar');

/** Cada rol ve únicamente sus módulos. */
function Protegida({ rol, children }) {
  const { usuario } = useAuth();
  if (!usuario) return <Navigate to="/login" replace />;
  if (usuario.rol !== rol) return <Navigate to={inicioDe(usuario.rol)} replace />;
  return children;
}

export default function App() {
  const { usuario } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={usuario ? <Navigate to={inicioDe(usuario.rol)} replace /> : <Login />} />
      <Route element={usuario ? <Layout /> : <Navigate to="/login" replace />}>
        <Route path="/generar" element={<Protegida rol="operador"><GenerarEtiqueta /></Protegida>} />
        <Route path="/reimpresiones" element={<Protegida rol="operador"><Reimpresiones /></Protegida>} />
        <Route path="/pedidos" element={<Protegida rol="administrador"><Pedidos /></Protegida>} />
        <Route path="/empleados" element={<Protegida rol="administrador"><Empleados /></Protegida>} />
        <Route path="/etiquetas" element={<Protegida rol="administrador"><Etiquetas /></Protegida>} />
      </Route>
      <Route path="*" element={<Navigate to={usuario ? inicioDe(usuario.rol) : '/login'} replace />} />
    </Routes>
  );
}

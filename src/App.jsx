import React, { useState, useEffect } from 'react';
import { User, LogOut, Loader2 } from 'lucide-react';
import Login from './components/Login';
import Inicio from './components/Inicio';
import NewRecording from './components/NewRecording';
import MultiView from './components/MultiView';
import { logout, checkSession } from './services/api';

/**
 * Shell Principal de la Aplicación (GD INTELITE)
 * Administra el estado de sesión, la navegación por pestañas y el control de roles.
 */
export default function App() {
  const [activeTab, setActiveTab] = useState('inicio');
  const [loadingSession, setLoadingSession] = useState(true);
  const [auth, setAuth] = useState({
    username: localStorage.getItem('username'),
    role: localStorage.getItem('role'),
    isAuthenticated: false,
  });

  // Verificación inicial de la sesión mediante Cookie HttpOnly (inmune a XSS)
  useEffect(() => {
    let isMounted = true;
    checkSession()
      .then((user) => {
        if (isMounted) {
          if (user) {
            setAuth({ username: user.username, role: user.role, isAuthenticated: true });
          } else {
            setAuth({ username: null, role: null, isAuthenticated: false });
          }
          setLoadingSession(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setAuth({ username: null, role: null, isAuthenticated: false });
          setLoadingSession(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleLoginSuccess = (data) => {
    setAuth({
      username: data.username,
      role: data.role,
      isAuthenticated: true,
    });
  };

  const handleLogout = async () => {
    await logout();
    setAuth({ username: null, role: null, isAuthenticated: false });
    setActiveTab('inicio');
  };

  if (loadingSession) {
    return (
      <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center text-gray-400 gap-3">
        <Loader2 size={32} className="animate-spin text-blue-500" />
        <span className="text-sm">Verificando sesión segura...</span>
      </div>
    );
  }

  // Si no está autenticado, mostramos el Panel de Login
  if (!auth.isAuthenticated) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  const isAdmin = auth.role === 'ADMIN';

  return (
    <div className="min-h-screen bg-gray-900 font-sans text-gray-100 flex flex-col">
      {/* Header Institucional GD INTELITE */}
      <header className="bg-gray-950 border-b border-gray-800 p-4 flex justify-between items-center h-20 shrink-0">
        <div className="flex items-center gap-2">
          <div className="bg-blue-600 text-white font-black p-2 rounded-xl shadow-lg shadow-blue-500/20 tracking-wider">
            GD
          </div>
          <h1 className="text-xl font-bold tracking-widest text-gray-200">INTELITE</h1>
        </div>

        {/* Navegación por pestañas */}
        <nav className="flex space-x-2">
          <button
            onClick={() => setActiveTab('inicio')}
            className={`px-4 py-2 rounded-lg transition-colors cursor-pointer text-sm ${
              activeTab === 'inicio'
                ? 'bg-gray-800 text-blue-400 font-bold'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            INICIO
          </button>

          {/* NEW-RECORDING: Visible prioritariamente para ADMIN, o accesible con vista controlada */}
          <button
            onClick={() => setActiveTab('new')}
            className={`px-4 py-2 rounded-lg transition-colors cursor-pointer text-sm ${
              activeTab === 'new'
                ? 'bg-gray-800 text-blue-400 font-bold'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            NEW-RECORDING
          </button>

          <button
            onClick={() => setActiveTab('multi')}
            className={`px-4 py-2 rounded-lg transition-colors cursor-pointer text-sm ${
              activeTab === 'multi'
                ? 'bg-gray-800 text-blue-400 font-bold'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            MULTI-VIEW
          </button>
        </nav>

        {/* Perfil del usuario y acción de logout */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5 bg-gray-900 border border-gray-800 px-3 py-1.5 rounded-xl text-sm">
            <User size={16} className="text-blue-400" />
            <span className="text-gray-200 font-medium">{auth.username}</span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                isAdmin
                  ? 'bg-blue-950 text-blue-300 border border-blue-700/60'
                  : 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
              }`}
            >
              {auth.role}
            </span>
          </div>

          <button
            onClick={handleLogout}
            className="flex items-center gap-2 border border-red-900/80 text-red-400 hover:text-white hover:bg-red-950/80 px-3 py-1.5 rounded-xl transition-colors text-sm cursor-pointer"
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">CERRAR SESIÓN</span>
          </button>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="flex-1">
        {activeTab === 'inicio' && (
          <Inicio
            role={auth.role}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'new' && (
          <NewRecording
            role={auth.role}
            username={auth.username}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'multi' && (
          <MultiView
            role={auth.role}
            username={auth.username}
          />
        )}
      </main>
    </div>
  );
}

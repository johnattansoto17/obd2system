import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CloudSyncService } from '../../services/CloudSyncService';
import type { CloudUser } from '../../services/CloudSyncService';

const syncService = new CloudSyncService();

export function CloudAuthCard() {
  const [loading, setLoading] = useState(true);
  const [hasUsers, setHasUsers] = useState(true);
  const [user, setUser] = useState<CloudUser | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const configured = syncService.isConfigured();

  const refresh = async () => {
    if (!configured) {
      setLoading(false);
      return;
    }
    try {
      const status = await syncService.getAuthStatus();
      setHasUsers(status.hasUsers);
      setUser(status.user);
      if (!status.hasUsers) {
        setMode('register');
      }
    } catch {
      // Sin conexión a VPS; se mantiene modo offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [configured]);

  if (!configured || loading) {
    return null;
  }

  const handleSubmit = async () => {
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'register') {
        const res = await syncService.register(name, email, password);
        setUser(res.user);
        setHasUsers(true);
      } else {
        const res = await syncService.login(email, password);
        setUser(res.user);
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    try {
      await syncService.logout();
      setUser(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (user) {
    return (
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.flexOne}>
            <Text style={styles.kicker}>CUENTA NUBE ACTIVA</Text>
            <Text style={styles.userName}>{user.name}</Text>
            <Text style={styles.userEmail}>
              {user.email} · {user.role === 'admin' ? 'Admin' : 'Taller'}
            </Text>
          </View>
          <Pressable style={styles.logoutBtn} onPress={() => void handleLogout()} disabled={submitting}>
            <Text style={styles.logoutText}>Salir</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>
        {hasUsers ? 'INICIAR SESIÓN (SYNC VPS)' : 'CREAR CUENTA ADMINISTRADOR'}
      </Text>
      <Text style={styles.helper}>
        {hasUsers
          ? 'Inicia sesión para sincronizar escaneos y generar enlaces /r/:id desde Web o iPhone.'
          : 'Aún no hay cuentas registradas. Crea la cuenta principal para proteger tus escaneos.'}
      </Text>

      {mode === 'register' && (
        <TextInput
          style={styles.input}
          placeholder="Nombre (ej. Juan Pérez)"
          placeholderTextColor="#64748B"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
      )}

      <TextInput
        style={styles.input}
        placeholder="Correo electrónico"
        placeholderTextColor="#64748B"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <TextInput
        style={styles.input}
        placeholder="Contraseña (mínimo 6 caracteres)"
        placeholderTextColor="#64748B"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        style={[styles.primaryBtn, submitting && styles.disabledBtn]}
        onPress={() => void handleSubmit()}
        disabled={submitting}
      >
        <Text style={styles.primaryBtnText}>
          {submitting
            ? 'Procesando...'
            : mode === 'register'
              ? 'Crear cuenta'
              : 'Entrar'}
        </Text>
      </Pressable>

      {hasUsers && (
        <Pressable
          style={styles.switchBtn}
          onPress={() => {
            setError('');
            setMode((prev) => (prev === 'login' ? 'register' : 'login'));
          }}
        >
          <Text style={styles.switchText}>
            {mode === 'login' ? '¿Tienes permiso? Crear cuenta' : 'Ya tengo cuenta, entrar'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 14,
    marginBottom: 14,
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#38BDF8',
  },
  helper: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 17,
  },
  userName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F8FAFC',
    marginTop: 2,
  },
  userEmail: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  input: {
    backgroundColor: '#0B1220',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#F8FAFC',
  },
  errorText: {
    fontSize: 12,
    color: '#F87171',
  },
  primaryBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 2,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  logoutBtn: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  logoutText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  switchBtn: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  switchText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
});

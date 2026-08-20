import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

export default function AttendanceCheckIn() {
  const [challengeId, setChallengeId] = useState('');
  const [pin, setPin] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [status, setStatus] = useState<'loading' | 'pin' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('t');
    if (!token) {
      setStatus('error');
      setMessage('QR code invalide');
      return;
    }

    apiRequest<{ challenge_id: string; pin: string; expires_at: string }>('/api/attendance/challenges/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_token: token }),
    })
      .then((response) => {
        setChallengeId(response.challenge_id);
        setPin(response.pin);
        setExpiresAt(response.expires_at);
        setStatus('pin');
      })
      .catch((error: unknown) => {
        setStatus('error');
        setMessage(error instanceof Error ? error.message : 'QR code indisponible');
      });
  }, []);

  async function confirmAttendance() {
    try {
      setStatus('loading');
      await apiRequest('/api/attendance/challenges/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge_id: challengeId, pin }),
      });
      setStatus('success');
      setMessage('Présence enregistrée');
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'PIN indisponible');
    }
  }

  return (
    <main className="min-h-screen bg-gray-50 px-6 py-12 flex items-center justify-center">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-lg">
        <h1 className="text-2xl font-bold text-gray-900">Présence</h1>
        {status === 'loading' && <p className="mt-6 text-gray-600">Vérification en cours...</p>}
        {status === 'pin' && (
          <>
            <p className="mt-6 text-gray-600">Votre PIN temporaire :</p>
            <strong className="mt-3 block text-5xl tracking-[0.35em] text-shm-red">{pin}</strong>
            <p className="mt-4 text-sm text-gray-500">
              Valable jusqu’à {new Date(expiresAt).toLocaleTimeString('fr-FR')}, une seule utilisation pendant 120 secondes.
            </p>
            <button
              type="button"
              onClick={confirmAttendance}
              className="mt-8 w-full rounded-lg bg-shm-red px-4 py-3 font-semibold text-white hover:bg-shm-purple"
            >
              Confirmer ma présence
            </button>
          </>
        )}
        {status === 'success' && <p className="mt-6 font-semibold text-green-700">{message}</p>}
        {status === 'error' && <p className="mt-6 text-red-700">{message}</p>}
      </section>
    </main>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Calendar, Copy, QrCode, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import Header from '../components/Header';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import { apiRequest } from '../lib/api';
import { supabase } from '../lib/supabase';

type Session = {
  id: string;
  title: string | null;
  date_time: string | null;
  created_at: string;
};

type ChallengeResponse = {
  challenge: {
    id: string;
    qr_token: string;
    pin: string;
    expires_at: string;
  };
};

const membersPortalUrl = import.meta.env.VITE_MEMBERS_PORTAL_URL;

export default function AttendanceChallenges() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [challenge, setChallenge] = useState<ChallengeResponse['challenge'] | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    async function loadSessions() {
      const { data, error: queryError } = await supabase
        .from('sessions')
        .select('id, title, date_time, created_at')
        .order('created_at', { ascending: false });

      if (queryError) {
        setError('Impossible de charger les séances');
      } else {
        setSessions(data || []);
      }
      setIsLoading(false);
    }

    loadSessions();
  }, []);

  const qrUrl = useMemo(() => {
    if (!challenge || !membersPortalUrl) return '';
    const url = new URL('/attendance-check-in', membersPortalUrl);
    url.searchParams.set('t', challenge.qr_token);
    return url.toString();
  }, [challenge]);

  async function createChallenge() {
    setError('');
    setCopied(false);

    if (!selectedSessionId) {
      setError('Sélectionnez une séance');
      return;
    }

    if (!membersPortalUrl) {
      setError('VITE_MEMBERS_PORTAL_URL doit être configurée pour générer le QR');
      return;
    }

    setIsCreating(true);
    try {
      const response = await apiRequest<ChallengeResponse>('/api/attendance/challenges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: selectedSessionId }),
      });
      setChallenge(response.challenge);
      setQrDataUrl(await QRCode.toDataURL(new URL('/attendance-check-in?t=' + encodeURIComponent(response.challenge.qr_token), membersPortalUrl).toString(), {
        width: 320,
        margin: 2,
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Impossible de créer le challenge');
    } finally {
      setIsCreating(false);
    }
  }

  async function copyPin() {
    if (!challenge) return;
    await navigator.clipboard.writeText(challenge.pin);
    setCopied(true);
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">
      <Header onMenuClick={() => setSidebarOpen(!sidebarOpen)} />
      <div className="flex flex-1">
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="flex-1 container mx-auto px-4 py-8">
          <div className="mb-8">
            <h1 className="section-title">QR / PIN de présence</h1>
            <p className="text-gray-600">Générez un challenge temporaire pour une séance existante.</p>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
            <section className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center gap-3 mb-6">
                <Calendar className="text-shm-red" size={22} />
                <h2 className="text-xl font-semibold text-gray-900">Sélectionner une séance</h2>
              </div>

              {isLoading ? (
                <p className="text-gray-500">Chargement des séances...</p>
              ) : (
                <select
                  value={selectedSessionId}
                  onChange={(event) => setSelectedSessionId(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-shm-red"
                >
                  <option value="">Choisir une séance</option>
                  {sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.title || 'Séance sans titre'} — {new Date(session.date_time || session.created_at).toLocaleDateString('fr-FR')}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={createChallenge}
                disabled={isCreating || isLoading}
                className="mt-6 w-full rounded-lg bg-gradient-to-r from-shm-red to-shm-purple px-4 py-3 font-semibold text-white transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isCreating ? 'Génération en cours...' : 'Créer un challenge'}
              </button>

              {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            </section>

            <section className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center gap-3 mb-6">
                <QrCode className="text-shm-red" size={22} />
                <h2 className="text-xl font-semibold text-gray-900">Challenge actif</h2>
              </div>

              {challenge && qrDataUrl ? (
                <div className="text-center">
                  <img src={qrDataUrl} alt="QR code de présence temporaire" className="mx-auto rounded-lg" />
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <span className="text-sm text-gray-600">PIN</span>
                    <strong className="text-3xl tracking-[0.35em] text-shm-red">{challenge.pin}</strong>
                    <button type="button" onClick={copyPin} className="rounded p-2 text-gray-500 hover:bg-gray-100" title="Copier le PIN">
                      <Copy size={18} />
                    </button>
                  </div>
                  {copied && <p className="mt-2 text-xs text-green-700">PIN copié</p>}
                  <div className="mt-5 flex items-center justify-center gap-2 text-sm text-gray-600">
                    <ShieldCheck size={16} className="text-green-600" />
                    Expire le {new Date(challenge.expires_at).toLocaleString('fr-FR')}
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-gray-500">Aucun challenge généré</div>
              )}
            </section>
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}

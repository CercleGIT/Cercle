'use client'
import { useEffect, useRef, useState } from 'react'
import Shell from '@/components/Shell'
import IconeIA from '@/components/IconeIA'
import { supabase } from '@/lib/supabase'

const CLE = 'cercle-ia-historique'
const SUGGESTIONS = [
  'Comment passer en live ?',
  'Aide-moi à écrire une publication',
  'Comment trouver des amis ?',
  'Traduis « Bonjour, comment vas-tu ? » en anglais',
  'Donne-moi une idée de défi pour mon groupe',
]

function Discussion({ user }) {
  const [msgs, setMsgs] = useState([])
  const [texte, setTexte] = useState('')
  const [attente, setAttente] = useState(false)
  const [erreur, setErreur] = useState('')
  const [copie, setCopie] = useState(null)
  const fin = useRef(null)

  useEffect(() => {
    try { setMsgs(JSON.parse(localStorage.getItem(CLE + ':' + user.id) || '[]')) } catch {}
  }, [user.id])
  useEffect(() => {
    try { localStorage.setItem(CLE + ':' + user.id, JSON.stringify(msgs.slice(-30))) } catch {}
    if (fin.current) fin.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs, attente, user.id])

  async function envoyer(contenu) {
    const t = String(contenu ?? texte).trim()
    if (!t || attente) return
    setErreur(''); setTexte('')
    const suite = [...msgs, { role: 'user', content: t }]
    setMsgs(suite); setAttente(true)
    try {
      const { data } = await supabase.auth.getSession()
      const r = await fetch('/api/cercle-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data.session?.access_token || '') },
        body: JSON.stringify({ messages: suite.slice(-10) }),
      })
      const d = await r.json()
      if (!r.ok) setErreur(d.erreur || 'Cercle IA est indisponible pour le moment.')
      else setMsgs([...suite, { role: 'assistant', content: d.reponse }])
    } catch {
      setErreur('Connexion impossible. Vérifie ta connexion et réessaie.')
    }
    setAttente(false)
  }
  async function copier(i, t) {
    try { await navigator.clipboard.writeText(t); setCopie(i); setTimeout(() => setCopie(null), 1500) } catch {}
  }
  function nouvelle() {
    if (window.confirm('Effacer cette conversation ?')) { setMsgs([]); setErreur('') }
  }

  return (
    <>
      <div className="box" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <IconeIA taille={40} />
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0 }}>Cercle IA</h2>
          <div className="muted">Ton assistante pour utiliser Cercle, écrire, traduire et trouver des idées.</div>
        </div>
        {msgs.length > 0 && <button className="alt sm" onClick={nouvelle}>Nouvelle</button>}
      </div>

      <div className="box" style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 260 }}>
        {!msgs.length && (
          <>
            <p style={{ margin: 0 }}>Bonjour ! Je suis Cercle IA. Pose-moi une question ou essaie une de ces idées :</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {SUGGESTIONS.map(s => <button key={s} type="button" className="alt sm" onClick={() => envoyer(s)}>{s}</button>)}
            </div>
          </>
        )}
        {msgs.map((m, i) => (
          <div key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%' }}>
            <div style={{
              padding: '9px 13px', borderRadius: 16, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
              background: m.role === 'user' ? 'var(--brand)' : 'var(--bg)', color: m.role === 'user' ? '#fff' : 'var(--ink)',
              border: m.role === 'user' ? 'none' : '1px solid var(--line)',
            }}>{m.content}</div>
            {m.role === 'assistant' && (
              <button type="button" className="lien-trad" onClick={() => copier(i, m.content)}>{copie === i ? '✓ Copié' : 'Copier'}</button>
            )}
          </div>
        ))}
        {attente && <div className="muted" style={{ alignSelf: 'flex-start' }}>Cercle IA réfléchit…</div>}
        <div ref={fin} />
      </div>

      {erreur && <p className="msg err" role="status">{erreur}</p>}
      <form className="saisie" onSubmit={e => { e.preventDefault(); envoyer() }}>
        <input value={texte} onChange={e => setTexte(e.target.value)} placeholder="Écris ton message à Cercle IA" aria-label="Message pour Cercle IA" maxLength={1000} />
        <button disabled={attente || !texte.trim()}>Envoyer</button>
      </form>
      <p className="muted" style={{ fontSize: 12 }}>Cercle IA peut se tromper. Ne partage jamais de mot de passe ni de code de confirmation. Limite : quelques dizaines de messages par jour.</p>
    </>
  )
}

export default function Page() { return <Shell>{user => <Discussion user={user} />}</Shell> }

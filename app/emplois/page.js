'use client'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import Shell from '@/components/Shell'
import Verifie from '@/components/Verifie'
import Traduire from '@/components/Traduire'
import IconeEmploi from '@/components/IconeEmploi'
import { supabase } from '@/lib/supabase'
import { PAYS_EMPLOI, TYPES_EMPLOI, ilYA, lienContact, nomPays, nomType } from '@/lib/emplois'

const PAGE = 30
const VIDE = { titre: '', entreprise: '', pays: '', ville: '', type: 'cdi', a_distance: false, description: '', salaire: '', contact: '', date_limite: '' }
const puce = actif => ({
  flex: 'none', margin: 0, padding: '7px 13px', borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: 'pointer',
  border: '1px solid ' + (actif ? 'var(--brand)' : 'var(--line)'), background: actif ? 'var(--brand)' : 'var(--card)', color: actif ? '#fff' : 'var(--ink)',
})
const etiquette = { display: 'inline-block', padding: '2px 9px', borderRadius: 12, fontSize: 12, fontWeight: 700, background: 'var(--bg)', border: '1px solid var(--line)', marginRight: 6 }

function Emplois({ user }) {
  const [offres, setOffres] = useState([])
  const [pays, setPays] = useState('')
  const [type, setType] = useState('')
  const [recherche, setRecherche] = useState('')
  const [mesOffres, setMesOffres] = useState(false)
  const [limite, setLimite] = useState(PAGE)
  const [ouvert, setOuvert] = useState(null)
  const [formulaire, setFormulaire] = useState(false)
  const [f, setF] = useState(VIDE)
  const [info, setInfo] = useState(null)
  const [charge, setCharge] = useState(true)
  const [fin, setFin] = useState(false)

  // Par défaut, on affiche les offres du pays de résidence du membre (s'il l'a indiqué à l'inscription)
  useEffect(() => {
    supabase.from('infos_privees').select('pays').eq('user_id', user.id).maybeSingle().then(({ data }) => {
      const p = data && PAYS_EMPLOI.find(x => x.nom === data.pays)
      if (p) { setPays(p.code); setF(v => ({ ...v, pays: p.code })) }
    })
  }, [user.id])

  const charger = useCallback(async () => {
    setCharge(true)
    let q = supabase.from('emplois')
      .select('id, titre, entreprise, pays, ville, type, a_distance, description, salaire, contact, date_limite, actif, created_at, auteur, profiles!auteur(nom, verifie)')
      .order('created_at', { ascending: false }).range(0, limite - 1)
    if (mesOffres) q = q.eq('auteur', user.id)
    else q = q.eq('actif', true)
    if (pays) q = q.eq('pays', pays)
    if (type) q = q.eq('type', type)
    const mot = recherche.trim().replace(/[%,()*]/g, ' ')
    if (mot.length >= 2) q = q.or('titre.ilike.%' + mot + '%,entreprise.ilike.%' + mot + '%,description.ilike.%' + mot + '%')
    const { data, error } = await q
    setCharge(false)
    if (error) return setInfo({ err: 'Impossible de charger les offres. As-tu lancé la requête « migration-emplois » dans Supabase ?' })
    const auj = new Date().toISOString().slice(0, 10)
    setFin((data || []).length < limite)
    setOffres((data || []).filter(o => mesOffres || !o.date_limite || o.date_limite >= auj))
  }, [pays, type, recherche, mesOffres, limite, user.id])
  useEffect(() => {
    const t = setTimeout(charger, 250)
    return () => clearTimeout(t)
  }, [charger])

  const maj = champ => e => setF({ ...f, [champ]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function publier(e) {
    e.preventDefault(); setInfo(null)
    if (f.titre.trim().length < 5) return setInfo({ err: 'Le titre doit contenir au moins 5 caractères.' })
    if (!f.pays) return setInfo({ err: 'Choisis le pays de l’offre.' })
    if (f.description.trim().length < 20) return setInfo({ err: 'Décris l’offre en au moins 20 caractères (missions, profil recherché).' })
    if (f.contact.trim().length < 5) return setInfo({ err: 'Indique comment postuler (e-mail, numéro WhatsApp ou lien).' })
    const { error } = await supabase.from('emplois').insert({
      auteur: user.id, titre: f.titre.trim(), entreprise: f.entreprise.trim() || null, pays: f.pays, ville: f.ville.trim() || null,
      type: f.type, a_distance: f.a_distance, description: f.description.trim(), salaire: f.salaire.trim() || null,
      contact: f.contact.trim(), date_limite: f.date_limite || null,
    })
    if (error) return setInfo({ err: /row-level security/i.test(error.message) ? 'Tu as atteint la limite de 5 offres par jour.' : 'Publication impossible : ' + error.message })
    setF({ ...VIDE, pays: f.pays }); setFormulaire(false); setInfo({ ok: 'Offre publiée !' }); charger()
  }
  async function retirer(o) {
    if (!window.confirm('Supprimer cette offre ?')) return
    await supabase.from('emplois').delete().eq('id', o.id)
    charger()
  }
  async function signaler(o) {
    const motif = window.prompt('Pourquoi signales-tu cette offre ? (arnaque, demande d’argent, fausse offre, autre)', '')
    if (motif === null) return
    const { error } = await supabase.from('emploi_reports').insert({ emploi_id: o.id, auteur: user.id, motif: motif.trim().slice(0, 300) || 'non précisé' })
    setInfo(!error ? { ok: 'Merci, l’offre a été signalée.' } : error.code === '23505' ? { err: 'Tu as déjà signalé cette offre.' } : { err: 'Signalement impossible.' })
  }

  return (
    <>
      <div className="box">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <IconeEmploi taille={34} />
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0 }}>Offres d’emploi</h2>
            <div className="muted">Afrique de l’Ouest : trouve un emploi ou diffuse une offre dans ton pays.</div>
          </div>
        </div>
        <p className="msg err" style={{ margin: '10px 0 0' }}>⚠️ Ne paie jamais pour obtenir un emploi. Un recruteur sérieux ne demande pas d’argent : signale toute offre suspecte.</p>
      </div>

      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6, marginBottom: 8 }}>
        <button type="button" style={puce(!pays)} onClick={() => { setPays(''); setLimite(PAGE) }}>Tous les pays</button>
        {PAYS_EMPLOI.map(p => <button key={p.code} type="button" style={puce(pays === p.code)} onClick={() => { setPays(p.code); setLimite(PAGE) }}>{p.nom}</button>)}
      </div>

      <div className="box">
        <input value={recherche} onChange={e => { setRecherche(e.target.value); setLimite(PAGE) }} placeholder="Rechercher un poste, une entreprise…" aria-label="Rechercher une offre" />
        <div className="actions">
          <select value={type} onChange={e => { setType(e.target.value); setLimite(PAGE) }} aria-label="Type de contrat" style={{ width: 'auto' }}>
            <option value="">Tous les contrats</option>
            {TYPES_EMPLOI.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <button type="button" className={mesOffres ? 'sm' : 'alt sm'} onClick={() => setMesOffres(!mesOffres)}>Mes offres</button>
          <button type="button" className="sm droite" onClick={() => setFormulaire(!formulaire)}>{formulaire ? 'Fermer' : '+ Publier une offre'}</button>
        </div>
      </div>

      {formulaire && (
        <form className="box" onSubmit={publier}>
          <h2>Publier une offre</h2>
          <label htmlFor="e-titre">Poste</label>
          <input id="e-titre" value={f.titre} onChange={maj('titre')} maxLength={120} placeholder="Ex. Comptable, Vendeur, Développeur web…" />
          <label htmlFor="e-ent">Entreprise ou employeur (facultatif)</label>
          <input id="e-ent" value={f.entreprise} onChange={maj('entreprise')} maxLength={100} />
          <label htmlFor="e-pays">Pays</label>
          <select id="e-pays" value={f.pays} onChange={maj('pays')}>
            <option value="">Choisir…</option>
            {PAYS_EMPLOI.map(p => <option key={p.code} value={p.code}>{p.nom}</option>)}
          </select>
          <label htmlFor="e-ville">Ville (facultatif)</label>
          <input id="e-ville" value={f.ville} onChange={maj('ville')} maxLength={80} />
          <label htmlFor="e-type">Type de contrat</label>
          <select id="e-type" value={f.type} onChange={maj('type')}>
            {TYPES_EMPLOI.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <label className="check"><input type="checkbox" checked={f.a_distance} onChange={maj('a_distance')} /> <span>Travail possible à distance</span></label>
          <label htmlFor="e-desc">Description (missions, profil recherché)</label>
          <textarea id="e-desc" rows={6} value={f.description} onChange={maj('description')} maxLength={4000} />
          <label htmlFor="e-sal">Salaire (facultatif)</label>
          <input id="e-sal" value={f.salaire} onChange={maj('salaire')} maxLength={80} placeholder="Ex. 150 000 FCFA / mois" />
          <label htmlFor="e-contact">Comment postuler ? (e-mail, numéro WhatsApp ou lien)</label>
          <input id="e-contact" value={f.contact} onChange={maj('contact')} maxLength={200} />
          <label htmlFor="e-lim">Date limite (facultatif)</label>
          <input id="e-lim" type="date" value={f.date_limite} onChange={maj('date_limite')} min={new Date().toISOString().slice(0, 10)} />
          <button>Publier l’offre</button>
          <p className="muted">Maximum 5 offres par jour. Toute demande d’argent aux candidats est interdite et entraîne la suppression de l’offre et du compte.</p>
        </form>
      )}

      {info && <p className={'msg ' + (info.err ? 'err' : 'ok')} role="status">{info.err || info.ok}</p>}
      {charge && !offres.length && <p className="muted">Chargement…</p>}
      {!charge && !offres.length && <p className="muted">Aucune offre pour le moment{pays ? ' en ' + nomPays(pays) : ''}. Sois le premier à en publier une !</p>}

      {offres.map(o => {
        const contact = lienContact(o.contact)
        const ouverte = ouvert === o.id
        return (
          <article className="box" key={o.id} style={o.actif ? undefined : { opacity: 0.6 }}>
            <h3 style={{ margin: '0 0 4px' }}>{o.titre}</h3>
            <div className="muted">{o.entreprise ? o.entreprise + ' · ' : ''}{o.ville ? o.ville + ', ' : ''}{nomPays(o.pays)}</div>
            <div style={{ margin: '8px 0' }}>
              <span style={etiquette}>{nomType(o.type)}</span>
              {o.a_distance && <span style={etiquette}>🏠 À distance</span>}
              {o.salaire && <span style={etiquette}>💰 {o.salaire}</span>}
              {o.date_limite && <span style={etiquette}>⏳ avant le {new Date(o.date_limite + 'T00:00:00').toLocaleDateString('fr-FR')}</span>}
            </div>
            {ouverte ? (
              <>
                <p className="texte" style={{ whiteSpace: 'pre-wrap' }}>{o.description}</p>
                <Traduire texte={o.description} auto />
                <p style={{ margin: '10px 0 0' }}>
                  <b>Comment postuler :</b>{' '}
                  {contact ? <a className="lien-externe" href={contact.href} target="_blank" rel="noopener noreferrer nofollow">{contact.texte}</a> : o.contact}
                </p>
              </>
            ) : (
              <p className="muted" style={{ margin: 0 }}>{o.description.slice(0, 140)}{o.description.length > 140 ? '…' : ''}</p>
            )}
            <div className="muted" style={{ marginTop: 6 }}>
              Publié {ilYA(o.created_at)} par <Link className="lienmembre" href={'/membre/' + o.auteur}><b>{o.profiles?.nom || 'Membre'}</b></Link>{o.profiles?.verifie && <Verifie />}
            </div>
            <div className="actions">
              <button type="button" className="sm" onClick={() => setOuvert(ouverte ? null : o.id)}>{ouverte ? 'Réduire' : 'Voir l’offre'}</button>
              {o.auteur === user.id
                ? <button type="button" className="alt sm droite" onClick={() => retirer(o)}>Supprimer</button>
                : <button type="button" className="alt sm droite" onClick={() => signaler(o)}>Signaler</button>}
            </div>
          </article>
        )
      })}
      {!fin && offres.length > 0 && <button className="alt" onClick={() => setLimite(limite + PAGE)}>Voir plus d’offres</button>}
    </>
  )
}

export default function Page() { return <Shell>{user => <Emplois user={user} />}</Shell> }

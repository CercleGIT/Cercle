import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { CONTEXTE } from '@/lib/ia-contexte'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

// Prestataires gratuits compatibles OpenAI. La clé de l'un d'eux suffit (variable d'environnement Vercel).
// Si un modèle est surchargé ou refusé, on essaie le suivant, puis le prestataire suivant s'il y en a un.
const FOURNISSEURS = [
  { nom: 'gemini', cle: 'GEMINI_API_KEY', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', modeles: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-flash-latest', 'gemini-2.0-flash'] },
  { nom: 'groq', cle: 'GROQ_API_KEY', url: 'https://api.groq.com/openai/v1/chat/completions', modeles: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'] },
  { nom: 'mistral', cle: 'MISTRAL_API_KEY', url: 'https://api.mistral.ai/v1/chat/completions', modeles: ['mistral-small-latest'] },
]

class ErreurIA extends Error {
  constructor(status, detail) { super('HTTP ' + status); this.status = status; this.detail = detail }
}

// Demande à Google quels modèles Gemini sont disponibles pour cette clé (leurs noms changent souvent)
let cacheModeles = { t: 0, liste: [] }
async function modelesGemini(cle) {
  if (Date.now() - cacheModeles.t < 600000 && cacheModeles.liste.length) return cacheModeles.liste
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': cle }, signal: AbortSignal.timeout(6000) })
    if (!r.ok) return []
    const d = await r.json()
    const noms = (d.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''))
    const bons = noms.filter(n => /^gemini-.*flash/.test(n) && !/(image|tts|live|audio|native|embedding|robotics|computer|thinking|exp|vision|latest)/.test(n))
    const note = n => (/preview|-\d{2}-\d{2}|-\d{3}$/.test(n) ? 10 : 0) + (/lite/.test(n) ? 0 : 1)
    bons.sort((a, b) => note(a) - note(b) || b.localeCompare(a, 'en', { numeric: true }))
    cacheModeles = { t: Date.now(), liste: bons }
    return bons
  } catch { return [] }
}

// Importance d'une erreur : on affiche la plus utile (surcharge ou quota avant « modèle introuvable »)
const rang = e => { const s = e && e.status; return s === 429 ? 6 : [500, 502, 503, 504].includes(s) ? 5 : s === 401 || s === 403 ? 4 : s === 400 ? 3 : s === 404 ? 1 : 2 }

function nettoyer(messages) {
  const liste = (Array.isArray(messages) ? messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, 1500) }))
    .slice(-10)
  while (liste.length && liste[0].role !== 'user') liste.shift()
  return liste
}

async function viaClaude(messages) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.IA_MODELE || 'claude-haiku-5-5', max_tokens: 800, system: CONTEXTE, messages }),
    signal: AbortSignal.timeout(20000),
  })
  if (!r.ok) throw new ErreurIA(r.status, (await r.text().catch(() => '')).slice(0, 300))
  const d = await r.json()
  return (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim()
}

async function viaCompatible(f, messages) {
  let modeles = process.env.IA_MODELE ? [process.env.IA_MODELE] : f.modeles
  if (f.nom === 'gemini' && !process.env.IA_MODELE) {
    const dyn = await modelesGemini(String(process.env[f.cle]).trim())
    modeles = [...new Set([...dyn.slice(0, 4), ...f.modeles])].slice(0, 6)
  }
  const debut = Date.now()
  const essais = []
  let meilleure = null
  for (const modele of modeles) {
    if (Date.now() - debut > 18000) break
    let erreurEssai = null
    try {
      const r = await fetch(f.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + String(process.env[f.cle]).trim() },
        body: JSON.stringify({ model: modele, messages: [{ role: 'system', content: CONTEXTE }, ...messages], max_tokens: 1500, temperature: 0.6 }),
        signal: AbortSignal.timeout(12000),
      })
      if (r.ok) {
        const d = await r.json()
        const texte = String(d.choices?.[0]?.message?.content || '').trim()
        if (texte) return texte
        erreurEssai = new ErreurIA(200, 'réponse vide')
        essais.push(modele + ' : réponse vide')
      } else {
        erreurEssai = new ErreurIA(r.status, (await r.text().catch(() => '')).slice(0, 300))
        essais.push(modele + ' : ' + r.status)
        if (r.status === 401 || r.status === 403) { meilleure = erreurEssai; break }   // clé refusée : inutile de continuer
      }
    } catch (e) {
      erreurEssai = e
      essais.push(modele + ' : ' + (e.name === 'TimeoutError' ? 'délai dépassé' : 'connexion'))
    }
    if (!meilleure || rang(erreurEssai) > rang(meilleure)) meilleure = erreurEssai
  }
  const e = meilleure || new ErreurIA(0, 'aucune réponse')
  e.essais = essais
  throw e
}

export async function POST(req) {
  const erreur = (texte, status) => NextResponse.json({ erreur: texte }, { status })

  const disponibles = [
    ...(process.env.ANTHROPIC_API_KEY ? ['claude'] : []),
    ...FOURNISSEURS.filter(f => process.env[f.cle]),
  ]
  if (!disponibles.length) return erreur('Cercle IA n’est pas encore activée.', 503)

  // Le membre doit être connecté
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '')
  if (!token) return erreur('Connecte-toi pour utiliser Cercle IA.', 401)
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: u } = await sb.auth.getUser(token)
  if (!u || !u.user) return erreur('Connecte-toi pour utiliser Cercle IA.', 401)

  let corps
  try { corps = await req.json() } catch { return erreur('Demande invalide.', 400) }
  const messages = nettoyer(corps.messages)
  if (!messages.length) return erreur('Écris un message.', 400)

  // Limite quotidienne par membre
  const limite = Number(process.env.IA_LIMITE_QUOTIDIENNE) || 30
  const { data: autorise, error: errQuota } = await sb.rpc('compter_ia', { limite })
  if (errQuota) return erreur('Cercle IA n’est pas encore prête (configuration en cours).', 503)
  if (autorise === false) return erreur('Tu as atteint la limite de ' + limite + ' messages par jour avec Cercle IA. Reviens demain !', 429)

  let derniere = null
  for (const f of disponibles) {
    try {
      return NextResponse.json({ reponse: f === 'claude' ? await viaClaude(messages) : await viaCompatible(f, messages) })
    } catch (e) {
      derniere = e
      console.error('Cercle IA :', f === 'claude' ? 'claude' : f.nom, e.status || e.name, e.detail || e.message)
    }
  }

  const s = derniere && derniere.status
  // Les administrateurs voient le détail des essais pour comprendre le problème
  let detail = ''
  if (derniere && derniere.essais && derniere.essais.length) {
    const { data: adm } = await sb.from('admins').select('user_id').eq('user_id', u.user.id).maybeSingle()
    if (adm) detail = ' Détail (administrateur) : ' + derniere.essais.join(' · ')
  }
  if (s === 429) return erreur('Cercle IA est très sollicitée (limite gratuite atteinte). Réessaie dans une minute.', 429)
  if (s === 500 || s === 502 || s === 503 || s === 504) return erreur('Le service d’IA est surchargé en ce moment (code ' + s + '). Réessaie dans un instant.' + detail, 502)
  if (s === 401 || s === 403) return erreur('Cercle IA est indisponible : la clé est refusée (code ' + s + '). Vérifie la clé dans Vercel.' + detail, 502)
  if (s === 404) return erreur('Cercle IA est indisponible : modèle introuvable (code 404).' + detail, 502)
  if (s === 400) return erreur('Cercle IA est indisponible : demande refusée par le fournisseur (code 400).' + detail, 502)
  const code = s ? 'code ' + s : derniere && derniere.name === 'TimeoutError' ? 'délai dépassé' : 'connexion impossible'
  return erreur('Cercle IA est indisponible pour le moment (' + code + '). Réessaie plus tard.' + detail, 502)
}

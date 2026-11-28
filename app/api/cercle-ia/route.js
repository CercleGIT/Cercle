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
  const modeles = process.env.IA_MODELE ? [process.env.IA_MODELE] : f.modeles
  const debut = Date.now()
  let derniere = null
  for (const modele of modeles) {
    if (Date.now() - debut > 18000) break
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
        derniere = new ErreurIA(200, 'réponse vide')
        continue
      }
      derniere = new ErreurIA(r.status, (await r.text().catch(() => '')).slice(0, 300))
      if (r.status === 401 || r.status === 403) break   // clé refusée : inutile d'essayer un autre modèle
    } catch (e) {
      derniere = e
    }
  }
  throw derniere || new ErreurIA(0, 'aucune réponse')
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
  if (s === 429) return erreur('Cercle IA est très sollicitée (limite gratuite atteinte). Réessaie dans une minute.', 429)
  if (s === 500 || s === 502 || s === 503 || s === 504) return erreur('Le service d’IA est surchargé en ce moment (code ' + s + '). Réessaie dans un instant.', 502)
  if (s === 401 || s === 403) return erreur('Cercle IA est indisponible : la clé est refusée (code ' + s + '). Vérifie la clé dans Vercel.', 502)
  if (s === 404) return erreur('Cercle IA est indisponible : modèle introuvable (code 404).', 502)
  if (s === 400) return erreur('Cercle IA est indisponible : demande refusée par le fournisseur (code 400).', 502)
  const code = s ? 'code ' + s : derniere && derniere.name === 'TimeoutError' ? 'délai dépassé' : 'connexion impossible'
  return erreur('Cercle IA est indisponible pour le moment (' + code + '). Réessaie plus tard.', 502)
}

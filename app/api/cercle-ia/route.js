import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { CONTEXTE } from '@/lib/ia-contexte'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

// Prestataires gratuits compatibles OpenAI. La clé de l'un d'eux suffit (variable d'environnement Vercel).
const FOURNISSEURS = [
  { cle: 'GEMINI_API_KEY', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', modele: 'gemini-2.5-flash' },
  { cle: 'GROQ_API_KEY', url: 'https://api.groq.com/openai/v1/chat/completions', modele: 'llama-3.3-70b-versatile' },
  { cle: 'MISTRAL_API_KEY', url: 'https://api.mistral.ai/v1/chat/completions', modele: 'mistral-small-latest' },
]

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
    signal: AbortSignal.timeout(25000),
  })
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e }
  const d = await r.json()
  return (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim()
}

async function viaCompatible(f, messages) {
  const r = await fetch(f.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + process.env[f.cle] },
    body: JSON.stringify({ model: process.env.IA_MODELE || f.modele, messages: [{ role: 'system', content: CONTEXTE }, ...messages], max_tokens: 1500, temperature: 0.6 }),
    signal: AbortSignal.timeout(25000),
  })
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e }
  const d = await r.json()
  return String(d.choices?.[0]?.message?.content || '').trim()
}

export async function POST(req) {
  const erreur = (texte, status) => NextResponse.json({ erreur: texte }, { status })

  const fournisseur = process.env.ANTHROPIC_API_KEY ? 'claude' : FOURNISSEURS.find(f => process.env[f.cle])
  if (!fournisseur) return erreur('Cercle IA n’est pas encore activée.', 503)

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

  try {
    const reponse = fournisseur === 'claude' ? await viaClaude(messages) : await viaCompatible(fournisseur, messages)
    return NextResponse.json({ reponse: reponse || 'Je n’ai pas pu répondre. Peux-tu reformuler ta question ?' })
  } catch (e) {
    if (e.status === 429) return erreur('Cercle IA est très sollicitée en ce moment. Réessaie dans une minute.', 429)
    return erreur('Cercle IA est indisponible pour le moment. Réessaie plus tard.', 502)
  }
}

// Offres d'emploi : pays d'Afrique de l'Ouest, types de contrat et outils
export const PAYS_EMPLOI = [
  { code: 'BJ', nom: 'Bénin' }, { code: 'BF', nom: 'Burkina Faso' }, { code: 'CV', nom: 'Cap-Vert' }, { code: 'CI', nom: 'Côte d’Ivoire' },
  { code: 'GM', nom: 'Gambie' }, { code: 'GH', nom: 'Ghana' }, { code: 'GN', nom: 'Guinée' }, { code: 'GW', nom: 'Guinée-Bissau' },
  { code: 'LR', nom: 'Liberia' }, { code: 'ML', nom: 'Mali' }, { code: 'MR', nom: 'Mauritanie' }, { code: 'NE', nom: 'Niger' },
  { code: 'NG', nom: 'Nigeria' }, { code: 'SN', nom: 'Sénégal' }, { code: 'SL', nom: 'Sierra Leone' }, { code: 'TG', nom: 'Togo' },
]
export const TYPES_EMPLOI = [
  ['cdi', 'CDI'], ['cdd', 'CDD'], ['stage', 'Stage'], ['alternance', 'Alternance'],
  ['freelance', 'Freelance'], ['benevolat', 'Bénévolat'], ['autre', 'Autre'],
]
export const nomPays = code => (PAYS_EMPLOI.find(p => p.code === code) || { nom: code }).nom
export const nomType = t => (TYPES_EMPLOI.find(x => x[0] === t) || [null, t])[1]

// Transforme le contact saisi (e-mail, lien ou numéro) en lien cliquable sûr ; null si le format n'est pas reconnu
export function lienContact(contact) {
  const c = String(contact || '').trim()
  if (/^https?:\/\//i.test(c)) return { href: c, texte: c.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 45) }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return { href: 'mailto:' + c, texte: c }
  const chiffres = c.replace(/[^\d+]/g, '')
  if (/^\+?\d{8,15}$/.test(chiffres)) return { href: 'https://wa.me/' + chiffres.replace('+', ''), texte: c + ' (WhatsApp)' }
  return null
}

export function ilYA(date) {
  const s = Math.max(0, Math.round((Date.now() - new Date(date).getTime()) / 1000))
  if (s < 3600) return 'il y a ' + Math.max(1, Math.round(s / 60)) + ' min'
  if (s < 86400) return 'il y a ' + Math.round(s / 3600) + ' h'
  const j = Math.round(s / 86400)
  return j < 30 ? 'il y a ' + j + ' jour' + (j > 1 ? 's' : '') : new Date(date).toLocaleDateString('fr-FR')
}

// Icône « Emplois » : mallette
export default function IconeEmploi({ taille = 26 }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="3" y="7" width="18" height="13" rx="2.5" />
      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
      <path d="M3 12.5h18" />
      <rect x="10.5" y="11" width="3" height="3" rx="0.8" fill="currentColor" stroke="none" />
    </svg>
  )
}

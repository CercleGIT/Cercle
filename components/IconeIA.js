// Icône « Cercle IA » : étoiles scintillantes
export default function IconeIA({ taille = 26 }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cercle-ia-degrade" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2455e6" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <path d="M10.5 3l1.9 5.6L18 10.5l-5.6 1.9L10.5 18l-1.9-5.6L3 10.5l5.6-1.9z" fill="url(#cercle-ia-degrade)" />
      <path d="M18.5 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill="url(#cercle-ia-degrade)" />
    </svg>
  )
}

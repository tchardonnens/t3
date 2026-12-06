/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: { primary: '#1d4ed8' },
      fontFamily: { sans: ['var(--font-inter)', 'system-ui', 'sans-serif'] },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } },
        'slide-in': { from: { opacity: 0, transform: 'translateX(12px)' }, to: { opacity: 1, transform: 'none' } },
        'drop-in': { from: { opacity: 0, transform: 'translateY(-4px) scale(.98)' }, to: { opacity: 1, transform: 'none' } },
        shimmer: { from: { backgroundPosition: '200% 0' }, to: { backgroundPosition: '-200% 0' } },
        ring: { from: { transform: 'scale(1)', opacity: .5 }, to: { transform: 'scale(2.6)', opacity: 0 } },
      },
      animation: {
        'fade-in': 'fade-in .35s cubic-bezier(.2,.7,.3,1) both',
        'slide-in': 'slide-in .3s cubic-bezier(.2,.7,.3,1) both',
        'drop-in': 'drop-in .15s ease-out both',
        shimmer: 'shimmer 1.6s linear infinite',
        ring: 'ring 1.8s cubic-bezier(.2,.7,.3,1) infinite',
      },
    },
  },
  plugins: [],
}

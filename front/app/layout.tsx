import './globals.css'
import { Inter } from 'next/font/google'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export const metadata = {
  title: 'T3 · Tailored tours of France',
  description: 'Day-by-day visits of museums, monuments, gardens and famous homes anywhere in France.',
  openGraph: { url: 'https://map.verycurious.xyz/' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  )
}

import Planner from "./components/form";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col">
      <header className="px-6 pt-12 pb-8 text-center">
        <h1 className="text-4xl md:text-6xl font-bold tracking-tight">Tailored tours 🇫🇷</h1>
        <p className="mt-3 text-lg text-stone-600 dark:text-stone-400">
          Pick a place and a number of days. We plan the visits, day by day.
        </p>
      </header>
      <Planner />
      <footer className="mt-auto px-6 py-8 text-center text-sm text-stone-500">
        Data: Ministère de la Culture, <a className="underline" href="https://www.data.gouv.fr/datasets/base-des-lieux-culturels-ouverts">Base des lieux culturels ouverts</a> and{" "}
        <a className="underline" href="https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1">Fréquentation des musées de France</a>.
        <br />
        <b><a href="https://thomascdnns.com">Made by Thomas Chardonnens ✌️</a></b>
      </footer>
    </main>
  )
}

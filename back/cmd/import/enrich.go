package main

// Bonus sources. Each one only adds to the sites: if it fails, the import logs it and goes on without it.

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"
	"t3/m/v2/models"
)

const (
	userAgent      = "t3-importer/1.0 (https://github.com/tchardonnens/t3)"
	qleverWikidata = "https://qlever.cs.uni-freiburg.de/api/wikidata"
	qleverOSM      = "https://qlever.cs.uni-freiburg.de/api/osm-planet"
	monumentsURL   = "https://static.data.gouv.fr/resources/frequentation-des-monuments-nationaux/20250827-135424/frequentation-des-monuments-nationaux.csv"
	stationsURL    = "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/gares-de-voyageurs/exports/csv"
	acceslibreAPI  = "https://www.data.gouv.fr/api/1/datasets/accessibilite-des-etablissements-recevant-du-public-erp-pour-les-personnes-en-situation-de-handicap/"
	datatourismAPI = "https://www.data.gouv.fr/api/1/datasets/datatourisme-la-plateforme-nationale-des-donnees-touristiques/"
	openagendaURL  = "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/evenements-publics-openagenda/exports/json"
)

var (
	firstURL = regexp.MustCompile(`https?://[^\s<>#]+`)
	// Words too common in site names to tell two places apart.
	generic = map[string]bool{
		"musee": true, "musees": true, "chateau": true, "eglise": true, "jardin": true, "jardins": true, "parc": true,
		"maison": true, "abbaye": true, "cathedrale": true, "chapelle": true, "saint": true, "sainte": true, "notre": true,
		"dame": true, "palais": true, "tour": true, "villa": true, "place": true, "hotel": true, "ville": true,
		"national": true, "nationale": true, "municipal": true, "departemental": true, "histoire": true, "arts": true,
		"centre": true, "site": true, "domaine": true, "ancien": true, "ancienne": true, "france": true, "francais": true,
	}
)

// sitesIndex finds the sites near a point, through a grid of about 1 km cells.
type sitesIndex struct {
	sites []models.Site
	words [][]string
	cells map[[2]int][]int
}

func cell(lat, lng float64) [2]int {
	return [2]int{int(math.Floor(lat * 100)), int(math.Floor(lng * 100))}
}

func newIndex(sites []models.Site) *sitesIndex {
	ix := &sitesIndex{sites: sites, words: make([][]string, len(sites)), cells: map[[2]int][]int{}}
	for i, s := range sites {
		ix.words[i] = keywords(s.Name, s.City)
		c := cell(s.Lat, s.Lng)
		ix.cells[c] = append(ix.cells[c], i)
	}
	return ix
}

// near calls fn for each site within km of the point (km at most 1, the cell size).
func (ix *sitesIndex) near(lat, lng, km float64, fn func(i int, d float64)) {
	c := cell(lat, lng)
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			for _, i := range ix.cells[[2]int{c[0] + dy, c[1] + dx}] {
				if d := haversine(lat, lng, ix.sites[i].Lat, ix.sites[i].Lng); d <= km {
					fn(i, d)
				}
			}
		}
	}
}

// match finds the closest site within 200 m whose name shares a distinctive word with `name`, or -1.
func (ix *sitesIndex) match(name, city string, lat, lng float64) int {
	words, best, bestD := keywords(name, city), -1, math.Inf(1)
	ix.near(lat, lng, 0.2, func(i int, d float64) {
		if d < bestD && shares(words, ix.words[i]) {
			best, bestD = i, d
		}
	})
	return best
}

// keywords are the words that tell a place apart: not generic ones, nor its town's name,
// which every other place in town shares.
func keywords(name, city string) []string {
	town := words(city)
	var out []string
	for _, w := range words(name) {
		if len(w) >= 4 && !generic[w] && !slices.Contains(town, w) {
			out = append(out, w)
		}
	}
	return out
}

func words(s string) []string {
	return strings.FieldsFunc(fold(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

func shares(a, b []string) bool { return overlap(a, b) > 0 }

func overlap(a, b []string) int {
	n := 0
	for _, w := range a {
		if slices.Contains(b, w) {
			n++
		}
	}
	return n
}

func fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if !unicode.Is(unicode.Mn, r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func haversine(lat1, lng1, lat2, lng2 float64) float64 {
	rad := math.Pi / 180
	a := math.Pow(math.Sin((lat2-lat1)*rad/2), 2) + math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Pow(math.Sin((lng2-lng1)*rad/2), 2)
	return 6371 * 2 * math.Asin(math.Sqrt(a))
}

func get(u string) (*http.Response, error) {
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", userAgent)
	resp, err := http.DefaultClient.Do(req)
	if err == nil && resp.StatusCode != 200 {
		resp.Body.Close()
		return nil, fmt.Errorf("GET %s: %s", u, resp.Status)
	}
	return resp, err
}

// qlever runs a SPARQL query and returns its rows, without the quotes and brackets around values.
func qlever(endpoint, query string) ([][]string, error) {
	for attempt := 0; ; attempt++ {
		rows, err := tsv(endpoint, query)
		if err == nil || attempt == 1 {
			return rows, err
		}
		log.Printf("qlever: %v, retrying in a minute", err)
		time.Sleep(time.Minute)
	}
}

func tsv(endpoint, query string) ([][]string, error) {
	req, _ := http.NewRequest("GET", endpoint+"?query="+url.QueryEscape(query), nil)
	req.Header.Set("Accept", "text/tab-separated-values")
	req.Header.Set("User-Agent", userAgent)
	var rows [][]string
	err := eachRow(req, '\t', func(r map[string]string, header []string) {
		row := make([]string, len(header))
		for i, h := range header {
			row[i] = strings.Trim(r[h], `"<>`)
		}
		rows = append(rows, row)
	})
	return rows, err
}

// wikidata gives each Mérimée or Muséofile id its Wikidata item, photo, Wikipedia article and UNESCO status.
type wikiEntry struct {
	item, image, wikipedia, lang, title, summary string
	unesco                                       bool
}

func wikidata() map[string]*wikiEntry {
	rows, err := qlever(qleverWikidata, `PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX schema: <http://schema.org/>
SELECT ?id ?item ?img ?en ?fr ?unesco WHERE {
  { ?item wdt:P380 ?id } UNION { ?item wdt:P539 ?id }
  OPTIONAL { ?item wdt:P18 ?img }
  OPTIONAL { ?en schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
  OPTIONAL { ?fr schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> }
  OPTIONAL { ?item wdt:P1435 wd:Q9259 . BIND("1" AS ?unesco) }
}`)
	out := map[string]*wikiEntry{}
	if err != nil {
		log.Printf("wikidata: skipped (%v)", err)
		return out
	}
	for _, r := range rows {
		e := out[r[0]]
		if e == nil {
			e = &wikiEntry{item: strings.TrimPrefix(r[1], "http://www.wikidata.org/entity/")}
			out[r[0]] = e
		}
		if e.image == "" && r[2] != "" {
			e.image = strings.Replace(r[2], "http://", "https://", 1) + "?width=800"
		}
		for i, lang := range []string{"en", "fr"} {
			if page := r[3+i]; page != "" && (e.wikipedia == "" || lang == "en" && e.lang != "en") {
				e.wikipedia, e.lang = page, lang
				e.title, _ = url.PathUnescape(page[strings.LastIndex(page, "/")+1:])
				break
			}
		}
		e.unesco = e.unesco || r[5] == "1"
	}
	return out
}

// summaries fills in the intro of each Wikipedia article, 20 articles per request.
func summaries(entries []*wikiEntry) {
	byLang := map[string][]*wikiEntry{}
	for _, e := range entries {
		if e.title != "" {
			byLang[e.lang] = append(byLang[e.lang], e)
		}
	}
	for lang, list := range byLang {
		for start := 0; start < len(list); start += 20 {
			batch := list[start:min(start+20, len(list))]
			titles := make([]string, len(batch))
			for i, e := range batch {
				titles[i] = e.title
			}
			got, err := extracts(lang, titles)
			for wait := 30 * time.Second; err != nil && strings.Contains(err.Error(), "429") && wait <= 2*time.Minute; wait *= 2 {
				log.Printf("wikipedia %s: rate limited, retrying in %s", lang, wait)
				time.Sleep(wait)
				got, err = extracts(lang, titles)
			}
			time.Sleep(200 * time.Millisecond) // Wikimedia asks API clients to keep their pace low
			if err != nil {
				log.Printf("wikipedia %s: stopped (%v)", lang, err)
				break
			}
			for _, e := range batch {
				e.summary = tidySummary(got[strings.ReplaceAll(e.title, "_", " ")])
			}
		}
	}
}

// extracts returns the intro of each article, keyed by the title asked for.
func extracts(lang string, titles []string) (map[string]string, error) {
	q := url.Values{"action": {"query"}, "prop": {"extracts"}, "exintro": {"1"}, "explaintext": {"1"}, "exsentences": {"4"},
		"exlimit": {"20"}, "redirects": {"1"}, "format": {"json"}, "formatversion": {"2"}, "titles": {strings.Join(titles, "|")}}
	resp, err := get("https://" + lang + ".wikipedia.org/w/api.php?" + q.Encode())
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var body struct {
		Query struct {
			Normalized, Redirects []struct{ From, To string }
			Pages                 []struct{ Title, Extract string }
		}
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return nil, err
	}
	page := map[string]string{}
	for _, p := range body.Query.Pages {
		page[p.Title] = strings.TrimSpace(p.Extract)
	}
	out := map[string]string{}
	for _, t := range titles {
		t = strings.ReplaceAll(t, "_", " ")
		final := t
		for _, steps := range [][]struct{ From, To string }{body.Query.Normalized, body.Query.Redirects} {
			for _, s := range steps {
				if s.From == final {
					final = s.To
				}
			}
		}
		out[t] = page[final]
	}
	return out, nil
}

// osmTags gives opening hours and wheelchair access from OpenStreetMap, keyed by Mérimée id, Muséofile id or Wikidata item.
type osmEntry struct{ hours, wheelchair string }

func osmTags() map[string]osmEntry {
	rows, err := qlever(qleverOSM, `PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
SELECT ?mhs ?museofile ?wd ?hours ?wheelchair WHERE {
  { ?o osmkey:ref:mhs ?mhs } UNION { ?o osmkey:ref:FR:museofile ?museofile } UNION { ?o osmkey:tourism "museum" ; osmkey:wikidata ?wd }
  OPTIONAL { ?o osmkey:wikidata ?wd }
  OPTIONAL { ?o osmkey:opening_hours ?hours }
  OPTIONAL { ?o osmkey:wheelchair ?wheelchair }
  FILTER(BOUND(?hours) || BOUND(?wheelchair))
}`)
	out := map[string]osmEntry{}
	if err != nil {
		log.Printf("openstreetmap: skipped (%v)", err)
		return out
	}
	for _, r := range rows {
		for _, key := range r[:3] {
			if key == "" {
				continue
			}
			e := out[key]
			e.hours, e.wheelchair = first(e.hours, r[3]), first(e.wheelchair, r[4])
			out[key] = e
		}
	}
	return out
}

// monumentVisitors adds the yearly visitors of the national monuments, matched by commune and name.
func monumentVisitors(ix *sitesIndex, communes []string) {
	rows, err := fetchCSV(monumentsURL, ';')
	if err != nil {
		log.Printf("monuments nationaux: skipped (%v)", err)
		return
	}
	byCommune := map[string][]int{}
	for i, c := range communes {
		byCommune[c] = append(byCommune[c], i)
	}
	latest, matched := map[string]int{}, 0
	for _, r := range rows {
		y, _ := strconv.Atoi(r["Année"])
		total, err := strconv.ParseFloat(r["Total"], 64)
		name := r["Nom de l'établissement"]
		if err != nil || y < latest[name] {
			continue
		}
		latest[name] = y
		words, best, most := keywords(name, r["Libellé géographique commune"]), -1, 0
		for _, i := range byCommune[r["Code Insee commune"]] {
			if n := overlap(words, ix.words[i]); n > most {
				best, most = i, n
			}
		}
		if best >= 0 && ix.sites[best].Visitors == 0 {
			ix.sites[best].Visitors = int(total)
			matched++
		}
	}
	log.Printf("monuments nationaux: %d sites", matched)
}

// stations gives each site its nearest SNCF station.
func stations(sites []models.Site) {
	rows, err := fetchCSV(stationsURL, ';')
	if err != nil {
		log.Printf("stations: skipped (%v)", err)
		return
	}
	type station struct {
		name     string
		lat, lng float64
	}
	var all []station
	for _, r := range rows {
		lat, lng, ok := strings.Cut(r["position_geographique"], ",")
		la, err1 := strconv.ParseFloat(strings.TrimSpace(lat), 64)
		ln, err2 := strconv.ParseFloat(strings.TrimSpace(lng), 64)
		if ok && err1 == nil && err2 == nil {
			all = append(all, station{r["nom"], la, ln})
		}
	}
	for i := range sites {
		best := math.Inf(1)
		for _, st := range all {
			if d := haversine(sites[i].Lat, sites[i].Lng, st.lat, st.lng); d < best {
				best, sites[i].Station = d, st.name
			}
		}
		sites[i].StationKm = math.Round(best*10) / 10
	}
	log.Printf("stations: %d", len(all))
}

// accessibility adds what acceslibre knows about getting in, for the site at the same place with a similar name.
func accessibility(ix *sitesIndex) {
	u, err := resourceURL(acceslibreAPI, "acceslibre.csv")
	if err != nil {
		log.Printf("acceslibre: skipped (%v)", err)
		return
	}
	matched := 0
	err = eachCSV(u, ',', func(r map[string]string) {
		lat, err1 := strconv.ParseFloat(r["latitude"], 64)
		lng, err2 := strconv.ParseFloat(r["longitude"], 64)
		if err1 != nil || err2 != nil {
			return
		}
		i := ix.match(r["name"], r["commune"], lat, lng)
		if i < 0 {
			return
		}
		matched++
		yes := func(cols ...string) bool {
			return slices.ContainsFunc(cols, func(c string) bool { return r[c] == "True" })
		}
		s := &ix.sites[i]
		if yes("entree_plain_pied", "entree_pmr", "entree_ascenseur_pmr") {
			s.Access = add(s.Access, "wheelchair")
		}
		if yes("sanitaires_adaptes") {
			s.Access = add(s.Access, "toilets")
		}
		if yes("stationnement_pmr", "stationnement_ext_pmr") {
			s.Access = add(s.Access, "parking")
		}
		if yes("accueil_equipements_malentendants_presence") {
			s.Access = add(s.Access, "hearing")
		}
		if yes("accueil_audiodescription_presence") {
			s.Access = add(s.Access, "audio-description")
		}
	})
	if err != nil {
		log.Printf("acceslibre: stopped (%v)", err)
	}
	log.Printf("acceslibre: %d sites", matched)
}

// events lists what is on at each site in the next two months, from OpenAgenda.
func events(ix *sitesIndex) []models.Event {
	now := time.Now().UTC()
	q := url.Values{
		"select": {"title_fr,canonicalurl,firstdate_begin,lastdate_end,location_name,location_city,location_coordinates,thumbnail"},
		"where": {fmt.Sprintf(`location_countrycode="FR" and lastdate_end >= "%s" and firstdate_begin <= "%s"`,
			now.Format("2006-01-02"), now.AddDate(0, 2, 0).Format("2006-01-02"))},
	}
	resp, err := get(openagendaURL + "?" + q.Encode())
	if err != nil {
		log.Printf("openagenda: skipped (%v)", err)
		return nil
	}
	defer resp.Body.Close()
	var rows []struct {
		Title string                      `json:"title_fr"`
		URL   string                      `json:"canonicalurl"`
		Start time.Time                   `json:"firstdate_begin"`
		End   time.Time                   `json:"lastdate_end"`
		Name  string                      `json:"location_name"`
		City  string                      `json:"location_city"`
		Image string                      `json:"thumbnail"`
		At    *struct{ Lat, Lon float64 } `json:"location_coordinates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&rows); err != nil {
		log.Printf("openagenda: skipped (%v)", err)
		return nil
	}
	var out []models.Event
	for _, e := range rows {
		if e.At == nil || e.Title == "" {
			continue
		}
		if i := ix.match(e.Name, e.City, e.At.Lat, e.At.Lon); i >= 0 {
			out = append(out, models.Event{SiteId: ix.sites[i].Id, Title: e.Title, Start: e.Start, End: e.End, URL: e.URL, Image: e.Image})
		}
	}
	log.Printf("openagenda: %d of %d upcoming events are at a site", len(out), len(rows))
	return out
}

// nearby keeps, for each site, the five closest restaurants and five closest hotels within 1 km, from DATAtourisme.
func nearby(ix *sitesIndex) []models.Nearby {
	urls, err := resourceURLs(datatourismAPI, "datatourisme-reg-")
	if err != nil {
		log.Printf("datatourisme: skipped (%v)", err)
		return nil
	}
	type key struct {
		site int
		kind string
	}
	best := map[key][]models.Nearby{}
	for _, u := range urls {
		err := eachCSV(u, ',', func(r map[string]string) {
			cats := r["Categories_de_POI"]
			kind := ""
			switch {
			case strings.Contains(cats, "#FoodEstablishment"):
				kind = "restaurant"
			case strings.Contains(cats, "#Accommodation"):
				kind = "hotel"
			default:
				return
			}
			lat, err1 := strconv.ParseFloat(r["Latitude"], 64)
			lng, err2 := strconv.ParseFloat(r["Longitude"], 64)
			if err1 != nil || err2 != nil {
				return
			}
			ix.near(lat, lng, 1, func(i int, d float64) {
				k := key{i, kind}
				n := models.Nearby{SiteId: ix.sites[i].Id, Kind: kind, Name: r["Nom_du_POI"], Lat: lat, Lng: lng,
					Website: firstURL.FindString(r["Contacts_du_POI"]), Km: math.Round(d*100) / 100}
				if slices.ContainsFunc(best[k], func(o models.Nearby) bool { return fold(o.Name) == fold(n.Name) }) {
					return // listed by several tourist offices
				}
				list := append(best[k], n)
				slices.SortFunc(list, func(a, b models.Nearby) int { return int((a.Km - b.Km) * 1000) })
				best[k] = list[:min(len(list), 5)]
			})
		})
		if err != nil {
			log.Printf("datatourisme %s: skipped (%v)", u, err)
		}
	}
	var out []models.Nearby
	for _, list := range best {
		out = append(out, list...)
	}
	log.Printf("datatourisme: %d places near %d site and kind pairs", len(out), len(best))
	return out
}

// resourceURL finds the current download link of a data.gouv.fr resource by its title.
func resourceURL(dataset, title string) (string, error) {
	urls, err := resourceURLs(dataset, title)
	if err != nil {
		return "", err
	}
	for _, u := range urls {
		if strings.HasSuffix(u, "/"+title) {
			return u, nil
		}
	}
	return "", fmt.Errorf("no resource named %s", title)
}

// resourceURLs lists the download links of a data.gouv.fr dataset's resources whose title starts with prefix.
func resourceURLs(dataset, prefix string) ([]string, error) {
	resp, err := get(dataset)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var body struct{ Resources []struct{ Title, URL string } }
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return nil, err
	}
	var out []string
	for _, r := range body.Resources {
		if strings.HasPrefix(r.Title, prefix) {
			out = append(out, r.URL)
		}
	}
	return out, nil
}

func add(list []string, v string) []string {
	if slices.Contains(list, v) {
		return list
	}
	return append(list, v)
}

// tidySummary drops the pronunciation and translation notes that open many articles:
// "The Musée d'Orsay (UK: MEW-zay dor-SAY, …; French: [myze dɔʁsɛ]) is a museum" becomes "The Musée d'Orsay is a museum".
func tidySummary(s string) string {
	open := strings.Index(s, " (")
	if open < 0 || open > strings.Index(s+". ", ". ") {
		return s
	}
	depth := 0
	for i := open + 1; i < len(s); i++ {
		switch s[i] {
		case '(':
			depth++
		case ')':
			depth--
			if depth == 0 {
				note := s[open:i]
				if strings.ContainsAny(note, "[;:") || strings.Contains(note, "French") {
					return s[:open] + s[i+1:]
				}
				return s
			}
		}
	}
	return s
}

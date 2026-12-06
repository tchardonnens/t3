// Rebuilds the sites database from the Ministry of Culture's open data (the Base des lieux culturels ouverts,
// museum and national monument attendance), enriched from Wikidata, Wikipedia, OpenStreetMap, acceslibre,
// SNCF stations, OpenAgenda events and DATAtourisme restaurants and hotels (see enrich.go).
//
//	go run ./cmd/import -o t3.db
package main

import (
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"t3/m/v2/models"
)

const (
	placesURL     = "https://ministere-culture.s3.sbg.io.cloud.ovh.net/BASE_DES_LIEUX/base_des_lieux_culturels_ouverts.csv"
	attendanceURL = "https://ministere-culture.s3.sbg.io.cloud.ovh.net/FREQ_MUSEES/ENTREES_ET_CATEGORIES_DE_PUBLIC.csv"
)

var (
	tags       = regexp.MustCompile(`<[^>]*>`)
	entity     = regexp.MustCompile(`&(#?\w+),`) // the export swapped the ";" ending HTML entities for ","
	spaces     = regexp.MustCompile(`[\s\x{00a0}]+`)
	cityInAddr = regexp.MustCompile(`\b\d{5}\s+([^,]+)`)
	museofile  = regexp.MustCompile(`M\d{4}`)
	officialID = regexp.MustCompile(`PA\d{8}|M\d{4}`) // Mérimée or Muséofile
	regions    = map[string]string{"Grand-Est": "Grand Est", "Pays-de-la-Loire": "Pays de la Loire"}
	labelKeys  = map[string]string{
		"Situé dans un espace inscrit à l'Unesco":   "unesco",
		"Musée de France":                           "musee-de-france",
		"Jardin remarquable":                        "jardin-remarquable",
		"Maison des illustres":                      "maison-des-illustres",
		"Monument historique classé":                "monument-historique",
		"Monument historique inscrit":               "monument-historique",
		"Monument historique partiellement inscrit": "monument-historique",
		"Monument national":                         "monument-national",
		"Architecture contemporaine remarquable":    "architecture-contemporaine",
	}
)

func main() {
	out := flag.String("o", "t3.db", "sqlite file to update")
	flag.Parse()

	museumRows, err := fetchCSV(attendanceURL, ';')
	check(err)
	placeRows, err := fetchCSV(placesURL, ';')
	check(err)
	visitors, wiki, osm := attendance(museumRows), wikidata(), osmTags()
	var sites []models.Site
	var communes []string
	for _, r := range placeRows {
		if s, ok := toSite(r, visitors, wiki, osm); ok {
			s.Id = len(sites) + 1
			sites = append(sites, s)
			communes = append(communes, r["code_commune"])
		}
	}
	addSummaries(sites, wiki)
	ix := newIndex(sites)
	monumentVisitors(ix, communes)
	stations(sites)
	accessibility(ix)
	upcoming, around := events(ix), nearby(ix)

	tmp := *out + ".new"
	os.Remove(tmp)
	db, err := gorm.Open(sqlite.Open(tmp), &gorm.Config{})
	check(err)
	check(db.AutoMigrate(tables...))
	check(db.CreateInBatches(sites, 500).Error)
	if len(upcoming) > 0 {
		check(db.CreateInBatches(upcoming, 500).Error)
	}
	if len(around) > 0 {
		check(db.CreateInBatches(around, 500).Error)
	}
	closeDB(db)
	check(replace(*out, tmp, len(sites)))

	count, withImage := map[string]int{}, 0
	for _, s := range sites {
		count[s.Type]++
		if s.Image != "" {
			withImage++
		}
	}
	log.Printf("%s now holds %d sites (%d with a photo): %v", *out, len(sites), withImage, count)
}

var tables = []any{&models.Site{}, &models.Event{}, &models.Nearby{}}

// addSummaries fetches the Wikipedia intro of the sites that have an article.
func addSummaries(sites []models.Site, wiki map[string]*wikiEntry) {
	byItem := map[string]*wikiEntry{}
	for _, e := range wiki {
		byItem[e.item] = e
	}
	var used []*wikiEntry
	seen := map[*wikiEntry]bool{}
	for _, s := range sites {
		if e := byItem[s.Wikidata]; e != nil && e.title != "" && !seen[e] {
			seen[e] = true
			used = append(used, e)
		}
	}
	summaries(used)
	n := 0
	for i := range sites {
		if e := byItem[sites[i].Wikidata]; e != nil && e.summary != "" {
			sites[i].Summary = e.summary
			n++
		}
	}
	log.Printf("wikipedia: %d summaries", n)
}

// replace swaps the rows of `out` for those of `tmp` in one transaction, so the running API
// switches from the old data to the new without a restart. A first run just moves the file.
func replace(out, tmp string, n int) error {
	if _, err := os.Stat(out); os.IsNotExist(err) {
		return os.Rename(tmp, out)
	}
	db, err := gorm.Open(sqlite.Open(out+"?_pragma=busy_timeout(10000)&_pragma=journal_mode(WAL)"), &gorm.Config{})
	if err != nil {
		return err
	}
	defer closeDB(db)
	if err := db.AutoMigrate(tables...); err != nil {
		return err
	}
	var current int64
	db.Model(&models.Site{}).Count(&current)
	if n < int(current)*9/10 {
		return fmt.Errorf("refusing to replace %d sites with %d: the source looks incomplete", current, n)
	}
	if err := db.Exec("ATTACH DATABASE ? AS fresh", tmp).Error; err != nil {
		return err
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		for _, model := range tables {
			stmt := &gorm.Statement{DB: tx}
			if err := stmt.Parse(model); err != nil {
				return err
			}
			cols := strings.Join(stmt.Schema.DBNames, ", ")
			if err := tx.Exec("DELETE FROM " + stmt.Table).Error; err != nil {
				return err
			}
			if err := tx.Exec("INSERT INTO " + stmt.Table + " (" + cols + ") SELECT " + cols + " FROM fresh." + stmt.Table).Error; err != nil {
				return err
			}
		}
		return nil
	})
	db.Exec("DETACH DATABASE fresh")
	if err != nil {
		return err
	}
	return os.Remove(tmp)
}

func closeDB(db *gorm.DB) {
	if sqlDB, err := db.DB(); err == nil {
		sqlDB.Close()
	}
}

// toSite keeps open places of the four kinds T3 plans trips around. The first matching kind wins.
func toSite(r map[string]string, visitors map[string]int, wiki map[string]*wikiEntry, osm map[string]osmEntry) (models.Site, bool) {
	labels, subdomains, access := list(r["labels_noms_publics"]), list(r["sous_domaines_noms_publics"]), list(r["accessible_au_public"])
	if slices.Contains(access, "fermé") || r["latitude"] == "" {
		return models.Site{}, false
	}
	var kind string
	switch {
	case slices.Contains(labels, "Maison des illustres"):
		kind = "illustrium"
	case slices.Contains(labels, "Musée de France"):
		kind = "museum"
	case slices.Contains(labels, "Jardin remarquable"):
		kind = "garden"
	case slices.Contains(subdomains, "Musée"):
		kind = "museum"
	case slices.Contains(subdomains, "Monument et Architecture") && slices.Contains(access, "ouvert"):
		kind = "monument"
	default:
		return models.Site{}, false
	}
	lat, err1 := strconv.ParseFloat(r["latitude"], 64)
	lng, err2 := strconv.ParseFloat(r["longitude"], 64)
	if err1 != nil || err2 != nil {
		return models.Site{}, false
	}
	s := models.Site{
		Name:        first(r["nom_usuel_du_lieu"], r["nom_du_lieu"]),
		Type:        kind,
		Lat:         lat,
		Lng:         lng,
		Street:      r["numero_et_libelle_voie"],
		Postcode:    r["code_postal"],
		City:        city(r),
		Department:  r["departement"],
		Region:      first(regions[r["region"]], r["region"]),
		Description: text(list(r["description"])),
	}
	for _, l := range list(r["site_internet_et_autres_liens"]) {
		if strings.HasPrefix(l, "http") {
			s.Website = l
			break
		}
	}
	images, credits := list(r["images"]), list(r["mentions_legales"])
	if len(images) > 0 {
		s.Image = images[0]
		if len(credits) > 0 {
			s.ImageCredit = credits[0]
		}
	}
	for _, id := range museofile.FindAllString(r["identifiant_origine"], -1) {
		s.Visitors = max(s.Visitors, visitors[id])
	}
	for _, l := range labels {
		if key := labelKeys[spaces.ReplaceAllString(l, " ")]; key != "" {
			s.Labels = add(s.Labels, key)
		}
	}
	for _, id := range officialID.FindAllString(r["identifiant_origine"]+" "+r["ref_merimee_jardin_remarquable"], -1) {
		if e := wiki[id]; e != nil {
			s.Wikidata, s.Wikipedia = first(s.Wikidata, e.item), first(s.Wikipedia, e.wikipedia)
			if s.Image == "" && e.image != "" {
				s.Image, s.ImageCredit = e.image, "Wikimedia Commons"
			}
			if e.unesco {
				s.Labels = add(s.Labels, "unesco")
			}
		}
		for _, key := range []string{id, s.Wikidata} {
			if o, ok := osm[key]; ok && key != "" {
				s.Hours = first(s.Hours, o.hours)
				if o.wheelchair == "yes" {
					s.Access = add(s.Access, "wheelchair")
				}
			}
		}
	}
	return s, true
}

// attendance gives each museum (by Muséofile id) its visitors in the latest year it reported.
func attendance(rows []map[string]string) map[string]int {
	year, out := map[string]int{}, map[string]int{}
	for _, r := range rows {
		y, _ := strconv.Atoi(r["annee"])
		n, err := strconv.Atoi(r["total"])
		if err != nil || y < year[r["IDMuseofile"]] {
			continue
		}
		year[r["IDMuseofile"]], out[r["IDMuseofile"]] = y, n
	}
	return out
}

// city prefers the spelling in the address ("Ségur-le-Château") over the upper-case commune field.
func city(r map[string]string) string {
	for _, a := range []string{r["adresse_entree_public"], r["adresse_complete"]} {
		if m := cityInAddr.FindStringSubmatch(a); m != nil {
			return strings.TrimSpace(m[1])
		}
	}
	return strings.Title(strings.ToLower(r["commune"]))
}

// list reads the export's array cells: `["a","b"]`, or several arrays joined by commas: `["a"],["b"]`.
func list(cell string) []string {
	if !strings.HasPrefix(cell, "[") {
		if cell == "" {
			return nil
		}
		return []string{cell}
	}
	var parts []json.RawMessage
	if json.Unmarshal([]byte("["+cell+"]"), &parts) != nil {
		return nil
	}
	var out []string
	for _, p := range parts {
		var many []string
		var one string
		if json.Unmarshal(p, &many) == nil {
			out = append(out, many...)
		} else if json.Unmarshal(p, &one) == nil {
			out = append(out, one)
		}
	}
	return slices.DeleteFunc(out, func(s string) bool { return strings.TrimSpace(s) == "" })
}

func text(htmlParts []string) string {
	t := entity.ReplaceAllString(strings.Join(htmlParts, " "), "&$1;")
	t = tags.ReplaceAllString(t, " ")
	t = spaces.ReplaceAllString(html.UnescapeString(t), " ")
	return strings.TrimSpace(strings.ReplaceAll(t, " ,", ","))
}

func first(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}

func fetchCSV(url string, comma rune) ([]map[string]string, error) {
	var rows []map[string]string
	err := eachCSV(url, comma, func(r map[string]string) { rows = append(rows, r) })
	return rows, err
}

// eachCSV streams a CSV file row by row, so large files never sit in memory whole.
func eachCSV(url string, comma rune, fn func(map[string]string)) error {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", userAgent)
	return eachRow(req, comma, func(r map[string]string, _ []string) { fn(r) })
}

func eachRow(req *http.Request, comma rune, fn func(row map[string]string, header []string)) error {
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("GET %s: %s", req.URL, resp.Status)
	}
	r := csv.NewReader(resp.Body)
	r.Comma, r.LazyQuotes, r.FieldsPerRecord, r.ReuseRecord = comma, true, -1, true
	header, err := r.Read()
	if err != nil {
		return err
	}
	header = slices.Clone(header)
	header[0] = strings.TrimPrefix(header[0], "\ufeff")
	for {
		rec, err := r.Read()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		row := make(map[string]string, len(header))
		for i, h := range header {
			if i < len(rec) {
				row[h] = rec[i]
			}
		}
		fn(row, header)
	}
}

func check(err error) {
	if err != nil {
		log.Fatal(fmt.Errorf("import: %w", err))
	}
}

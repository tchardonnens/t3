// Rebuilds the sites database from the Ministry of Culture's open data:
// the Base des lieux culturels ouverts, plus museum attendance from Fréquentation des musées de France.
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
	"net/url"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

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
)

func main() {
	out := flag.String("o", "t3.db", "sqlite file to update")
	flag.Parse()

	visitors := attendance(fetch(attendanceURL))
	photos := wikidataPhotos()
	var sites []models.Site
	for _, r := range fetch(placesURL) {
		if s, ok := toSite(r, visitors, photos); ok {
			sites = append(sites, s)
		}
	}

	tmp := *out + ".new"
	os.Remove(tmp)
	db, err := gorm.Open(sqlite.Open(tmp), &gorm.Config{})
	check(err)
	check(db.AutoMigrate(&models.Site{}))
	check(db.CreateInBatches(sites, 500).Error)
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
	if err := db.AutoMigrate(&models.Site{}); err != nil {
		return err
	}
	var current int64
	db.Model(&models.Site{}).Count(&current)
	if n < int(current)*9/10 {
		return fmt.Errorf("refusing to replace %d sites with %d: the source looks incomplete", current, n)
	}
	cols := `id, name, lat, lng, type, postcode, region, department, city, street, website, description, image, image_credit, visitors`
	if err := db.Exec("ATTACH DATABASE ? AS fresh", tmp).Error; err != nil {
		return err
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("DELETE FROM sites").Error; err != nil {
			return err
		}
		return tx.Exec("INSERT INTO sites (" + cols + ") SELECT " + cols + " FROM fresh.sites").Error
	})
	db.Exec("DETACH DATABASE fresh")
	if err != nil {
		return err
	}
	return os.Remove(tmp)
}

// sparql runs a Wikidata query, trying again once after a rate limit or a timeout.
func sparql(query string) (*http.Response, error) {
	for attempt := 0; ; attempt++ {
		req, _ := http.NewRequest("GET", "https://query.wikidata.org/sparql?query="+url.QueryEscape(query), nil)
		req.Header.Set("Accept", "application/sparql-results+json")
		req.Header.Set("User-Agent", "t3-importer/1.0 (https://github.com/tchardonnens/t3)")
		resp, err := http.DefaultClient.Do(req)
		if err == nil && resp.StatusCode == 200 {
			return resp, nil
		}
		if err == nil {
			resp.Body.Close()
			err = fmt.Errorf("HTTP %s", resp.Status)
		}
		if attempt == 1 {
			return nil, err
		}
		log.Printf("wikidata: %v, retrying in a minute", err)
		time.Sleep(time.Minute)
	}
}

func closeDB(db *gorm.DB) {
	if sqlDB, err := db.DB(); err == nil {
		sqlDB.Close()
	}
}

// wikidataPhotos maps Mérimée (monuments) and Muséofile (museums) ids to a Wikimedia Commons photo.
// Photos are a bonus: if Wikidata is down, the import goes on without them.
func wikidataPhotos() map[string]string {
	photos := map[string]string{}
	for _, prop := range []string{"P380", "P539"} {
		resp, err := sparql("SELECT ?id ?img WHERE { ?item wdt:" + prop + " ?id; wdt:P18 ?img }")
		if err != nil {
			log.Printf("wikidata %s: skipped (%v)", prop, err)
			continue
		}
		var body struct {
			Results struct {
				Bindings []struct{ Id, Img struct{ Value string } }
			}
		}
		err = json.NewDecoder(resp.Body).Decode(&body)
		resp.Body.Close()
		if err != nil {
			log.Printf("wikidata %s: skipped (%v)", prop, err)
			continue
		}
		for _, b := range body.Results.Bindings {
			if _, ok := photos[b.Id.Value]; !ok {
				photos[b.Id.Value] = strings.Replace(b.Img.Value, "http://", "https://", 1) + "?width=800"
			}
		}
	}
	return photos
}

// toSite keeps open places of the four kinds T3 plans trips around. The first matching kind wins.
func toSite(r map[string]string, visitors map[string]int, photos map[string]string) (models.Site, bool) {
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
	for _, id := range officialID.FindAllString(r["identifiant_origine"], -1) {
		if s.Image == "" && photos[id] != "" {
			s.Image, s.ImageCredit = photos[id], "Wikimedia Commons"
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

func fetch(url string) []map[string]string {
	resp, err := http.Get(url)
	check(err)
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		log.Fatalf("GET %s: %s", url, resp.Status)
	}
	r := csv.NewReader(resp.Body)
	r.Comma, r.LazyQuotes, r.FieldsPerRecord = ';', true, -1
	header, err := r.Read()
	check(err)
	header[0] = strings.TrimPrefix(header[0], "\ufeff")
	var rows []map[string]string
	for {
		rec, err := r.Read()
		if err == io.EOF {
			return rows
		}
		check(err)
		row := map[string]string{}
		for i, h := range header {
			if i < len(rec) {
				row[h] = rec[i]
			}
		}
		rows = append(rows, row)
	}
}

func check(err error) {
	if err != nil {
		log.Fatal(fmt.Errorf("import: %w", err))
	}
}

package models

import "time"

type Site struct {
	Id          int      `json:"id" gorm:"primary_key"`
	Name        string   `json:"name"`
	Lat         float64  `json:"lat"`
	Lng         float64  `json:"lng"`
	Type        string   `json:"type" gorm:"index"`
	Postcode    string   `json:"postcode"`
	Region      string   `json:"region"`
	Department  string   `json:"department"`
	City        string   `json:"city"`
	Street      string   `json:"address"`
	Website     string   `json:"website"`
	Description string   `json:"description"`
	Image       string   `json:"image"`
	ImageCredit string   `json:"image_credit"`
	Visitors    int      `json:"visitors"` // yearly visitors, museums and national monuments; 0 when unknown
	Wikidata    string   `json:"wikidata"`
	Wikipedia   string   `json:"wikipedia"`
	Summary     string   `json:"summary"`                       // the Wikipedia article's intro, English when there is one
	Labels      []string `json:"labels" gorm:"serializer:json"` // unesco, musee-de-france, monument-historique, …
	Hours       string   `json:"hours"`                         // OpenStreetMap opening_hours syntax
	Access      []string `json:"access" gorm:"serializer:json"` // wheelchair, toilets, parking, hearing, audio-description
	Station     string   `json:"station"`
	StationKm   float64  `json:"station_km"`
	Events      []Event  `json:"events,omitempty"`
	Nearby      []Nearby `json:"nearby,omitempty"`
}

// Event is an upcoming event held at a site, from OpenAgenda.
type Event struct {
	Id     int       `json:"-" gorm:"primary_key"`
	SiteId int       `json:"-" gorm:"index"`
	Title  string    `json:"title"`
	Start  time.Time `json:"start"`
	End    time.Time `json:"end"`
	URL    string    `json:"url"`
	Image  string    `json:"image"`
}

// Nearby is a restaurant or a hotel close to a site, from DATAtourisme.
type Nearby struct {
	Id      int     `json:"-" gorm:"primary_key"`
	SiteId  int     `json:"-" gorm:"index"`
	Kind    string  `json:"kind"` // restaurant or hotel
	Name    string  `json:"name"`
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
	Website string  `json:"website"`
	Km      float64 `json:"km"`
}

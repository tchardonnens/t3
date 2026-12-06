package main

import (
	"slices"
	"testing"

	"t3/m/v2/models"
)

func TestList(t *testing.T) {
	cases := map[string][]string{
		``:                               nil,
		`plain`:                          {"plain"},
		`["a","b"]`:                      {"a", "b"},
		`["Musée"],["Monument"],[],[""]`: {"Musée", "Monument"},
	}
	for in, want := range cases {
		if got := list(in); !slices.Equal(got, want) {
			t.Errorf("list(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestText(t *testing.T) {
	got := text([]string{`<p>Phare d&rsquo,Eckmühl.&nbsp,L’ancien <b>phare</b></p>`, `<p>suite , fin</p>`})
	if want := "Phare d’Eckmühl. L’ancien phare suite, fin"; got != want {
		t.Errorf("text = %q, want %q", got, want)
	}
}

func TestMatch(t *testing.T) {
	ix := newIndex([]models.Site{
		{Name: "Cathédrale Notre-Dame de Reims", City: "Reims", Lat: 49.2536, Lng: 4.0341},
		{Name: "Conservatoire à rayonnement régional de Reims", City: "Reims", Lat: 49.2540, Lng: 4.0345},
	})
	cases := []struct {
		name string
		want int
	}{
		{"Cathédrale de Reims", -1}, // only generic and town words left
		{"Notre-Dame cathedral, Reims", -1},
		{"Conservatoire de Reims", 1},
		{"Atelier - Reims", -1},
	}
	for _, c := range cases {
		if got := ix.match(c.name, "Reims", 49.2537, 4.0342); got != c.want {
			t.Errorf("match(%q) = %d, want %d", c.name, got, c.want)
		}
	}
}

func TestTidySummary(t *testing.T) {
	cases := map[string]string{
		"The Musée d'Orsay (UK: MEW-zay dor-SAY, US: mew-ZAY -, French: [myze dɔʁsɛ]; English: Orsay Museum) is a museum in Paris.": "The Musée d'Orsay is a museum in Paris.",
		"The Louvre Palace (French: Palais du Louvre, [palɛ dy luvʁ]), often referred to simply as the Louvre, is a palace.":        "The Louvre Palace, often referred to simply as the Louvre, is a palace.",
		"Fort Boyard (1801–1857) is a fort.": "Fort Boyard (1801–1857) is a fort.",
		"A church. Built (in part) later.":   "A church. Built (in part) later.",
	}
	for in, want := range cases {
		if got := tidySummary(in); got != want {
			t.Errorf("tidySummary(%q) = %q, want %q", in, got, want)
		}
	}
}
